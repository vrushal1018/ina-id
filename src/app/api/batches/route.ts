     import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  activateUploadByFileHash,
  createBatch,
  deactivateAllBatches,
  findBatchesByFileHash,
  insertEmployees,
  listBatches,
  type EmployeeRecord,
  type ValidationErrorItem,
} from "@/lib/db";
import { parseAndValidateExcel } from "@/lib/excel";
import {
  extractPhotosFromZip,
  matchPhotoForEmployee,
  type ExtractedPhoto,
} from "@/lib/photos";
import { savePrivateFile } from "@/lib/storage";
import { getOfficeById } from "@/lib/offices";
import {
  isPythonPipelineAvailable,
  processPhotosWithPythonPipeline,
} from "@/lib/photo-python";

const MAX_EXCEL_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_ZIP_BYTES = 100 * 1024 * 1024; // 100MB

export async function GET() {
  try {
    await requireAuth();
    const batches = await listBatches();
    return NextResponse.json({ batches });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth();
    const formData = await req.formData();

    const excelFile = formData.get("excel");
    const photosZip = formData.get("photos");
    const batchNameInput = formData.get("batchName");

    if (!(excelFile instanceof File)) {
      return NextResponse.json(
        { error: "Please upload an Excel (.xlsx) file." },
        { status: 400 }
      );
    }

    const excelExt = path.extname(excelFile.name).toLowerCase();
    if (excelExt !== ".xlsx") {
      return NextResponse.json(
        { error: "Only .xlsx Excel files are supported." },
        { status: 400 }
      );
    }

    if (excelFile.size === 0 || excelFile.size > MAX_EXCEL_BYTES) {
      return NextResponse.json(
        { error: "Excel file must be between 1 byte and 10 MB." },
        { status: 400 }
      );
    }

    let photoMap = new Map<string, ExtractedPhoto>();
    let zipBuf: Buffer | null = null;
    if (photosZip instanceof File && photosZip.size > 0) {
      const zipExt = path.extname(photosZip.name).toLowerCase();
      if (zipExt !== ".zip") {
        return NextResponse.json(
          { error: "Photos package must be a .zip archive." },
          { status: 400 }
        );
      }
      if (photosZip.size > MAX_ZIP_BYTES) {
        return NextResponse.json(
          { error: "Photos ZIP archive must not exceed 100 MB." },
          { status: 400 }
        );
      }
      zipBuf = Buffer.from(await photosZip.arrayBuffer());
      photoMap = await extractPhotosFromZip(zipBuf);
    }

    const excelBuf = Buffer.from(await excelFile.arrayBuffer());
    const hasher = crypto.createHash("sha256").update(excelBuf);
    if (zipBuf) {
      hasher.update(zipBuf);
    }
    const fileHash = hasher.digest("hex");

    const existingBatches = await findBatchesByFileHash(fileHash);
    if (
      existingBatches.length > 0 &&
      existingBatches.every((b) => (b.pipeline_version ?? 1) >= 2)
    ) {
      const activated = await activateUploadByFileHash(fileHash);
      const total = activated.reduce((sum, b) => sum + b.total_records, 0);
      const valid = activated.reduce((sum, b) => sum + b.valid_records, 0);
      const invalid = activated.reduce((sum, b) => sum + b.failed_records, 0);

      return NextResponse.json(
        {
          batch: activated[0],
          batches: activated,
          deduplicated: true,
          summary: {
            total,
            valid,
            invalid,
            locationsCreated: activated.length,
          },
        },
        { status: 200 }
      );
    }

    const { rows, sheetError } = await parseAndValidateExcel(excelBuf, {
      rawImages: isPythonPipelineAvailable(),
    });

    if (sheetError) {
      return NextResponse.json({ error: sheetError }, { status: 400 });
    }

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "The uploaded Excel sheet contains no employee rows." },
        { status: 400 }
      );
    }

    const baseBatchName =
      typeof batchNameInput === "string" && batchNameInput.trim()
        ? batchNameInput.trim()
        : path.basename(excelFile.name, excelExt);

    // Group rows by matched office_id so each location gets its own batch
    const groupedByOffice = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = groupedByOffice.get(row.office_id) || [];
      list.push(row);
      groupedByOffice.set(row.office_id, list);
    }

    await deactivateAllBatches();

    // Collect all matched raw photos across the sheet and run the 3-stage Python pipeline
    // (rembg u2net_human_seg + MediaPipe FaceDetector + OpenCV FSRCNN_x3) once for the batch when available.
    const rawPhotoInputs = new Map<string, { buffer: Buffer; ext: string }>();
    for (const row of rows) {
      const safeEmpId = (row.employee_id || `row_${row.rowNumber}`).replace(
        /[^a-zA-Z0-9_-]/g,
        "_"
      );
      if (row.embeddedPhoto) {
        rawPhotoInputs.set(safeEmpId, {
          buffer: row.embeddedPhoto.buffer,
          ext: row.embeddedPhoto.ext,
        });
      } else {
        const matched = matchPhotoForEmployee(
          photoMap,
          row.photo_filename,
          row.employee_id
        );
        if (matched) {
          rawPhotoInputs.set(safeEmpId, {
            buffer: matched.buffer,
            ext: matched.ext,
          });
        }
      }
    }
    const pythonEnhancedPhotos = await processPhotosWithPythonPipeline(rawPhotoInputs);

    const uploadId = crypto.randomUUID();
    const multiLocation = groupedByOffice.size > 1;
    const createdBatches = [];
    let totalValid = 0;
    let totalInvalid = 0;

    const uploadTasks: Array<() => Promise<unknown>> = [
      () =>
        savePrivateFile(`uploads/${uploadId}/source.xlsx`, excelBuf, {
          skipDeleteCheck: true,
        }),
    ];

    for (const [officeId, officeRows] of groupedByOffice.entries()) {
      const batchId = crypto.randomUUID();
      const office = getOfficeById(officeId);
      const batchName = multiLocation
        ? `${baseBatchName} — ${office.city}`
        : baseBatchName;

      let validCount = 0;
      let invalidCount = 0;
      const employeeRecords: Omit<EmployeeRecord, "created_at" | "updated_at">[] =
        [];

      for (const row of officeRows) {
        const errors: ValidationErrorItem[] = [...row.errors];
        const safeEmpId = (row.employee_id || `row_${row.rowNumber}`).replace(
          /[^a-zA-Z0-9_-]/g,
          "_"
        );

        let photoStorageKey: string | null = null;
        let resolvedPhotoName = row.photo_filename;

        const pyEnhanced = pythonEnhancedPhotos.get(safeEmpId);
        if (pyEnhanced) {
          photoStorageKey = `batches/${batchId}/photos/${safeEmpId}.png`;
          const key = photoStorageKey;
          uploadTasks.push(() =>
            savePrivateFile(key, pyEnhanced, { skipDeleteCheck: true })
          );
          if (!resolvedPhotoName) {
            resolvedPhotoName = `${safeEmpId}.png`;
          }
        } else if (row.embeddedPhoto) {
          photoStorageKey = `batches/${batchId}/photos/${safeEmpId}${row.embeddedPhoto.ext}`;
          const key = photoStorageKey;
          const buf = row.embeddedPhoto.buffer;
          uploadTasks.push(() =>
            savePrivateFile(key, buf, { skipDeleteCheck: true })
          );
          if (!resolvedPhotoName) {
            resolvedPhotoName = `${safeEmpId}${row.embeddedPhoto.ext}`;
          }
        } else {
          const matchedPhoto = matchPhotoForEmployee(
            photoMap,
            row.photo_filename,
            row.employee_id
          );

          if (matchedPhoto) {
            photoStorageKey = `batches/${batchId}/photos/${safeEmpId}${matchedPhoto.ext}`;
            const key = photoStorageKey;
            const buf = matchedPhoto.buffer;
            uploadTasks.push(() =>
              savePrivateFile(key, buf, { skipDeleteCheck: true })
            );
            if (!resolvedPhotoName) {
              resolvedPhotoName = matchedPhoto.filename;
            }
          }
        }

        const isValid = errors.length === 0;
        if (isValid) validCount++;
        else invalidCount++;

        employeeRecords.push({
          id: crypto.randomUUID(),
          batch_id: batchId,
          row_number: row.rowNumber,
          employee_id: row.employee_id,
          name: row.name,
          dob: row.dob,
          gender: row.gender,
          doj: row.doj,
          designation: row.designation,
          uid: row.uid,
          emergency_contact: row.emergency_contact,
          blood_group: row.blood_group,
          photo_filename: resolvedPhotoName,
          photo_storage_key: photoStorageKey,
          photo_zoom: 1,
          photo_offset_x: 0,
          photo_offset_y: 0,
          photo_rotation: 0,
          office_id: row.office_id,
          pdf_storage_key: null,
          generation_status: isValid ? "valid" : "invalid",
          generation_error: null,
          validation_errors: errors,
        });
      }

      totalValid += validCount;
      totalInvalid += invalidCount;

      const batch = await createBatch({
        id: batchId,
        batchName,
        uploadedBy: session.sub,
        sourceFileName: excelFile.name,
        totalRecords: officeRows.length,
        validRecords: validCount,
        failedRecords: invalidCount,
        officeId,
        uploadId,
        fileHash,
        isActive: true,
        status: validCount > 0 ? "ready" : "failed",
      });

      await insertEmployees(employeeRecords);
      createdBatches.push(batch);
    }

    // Upload source.xlsx (once) and all photo files concurrently in chunks of 12
    const CONCURRENCY = 12;
    for (let i = 0; i < uploadTasks.length; i += CONCURRENCY) {
      await Promise.all(uploadTasks.slice(i, i + CONCURRENCY).map((fn) => fn()));
    }

    return NextResponse.json(
      {
        batch: createdBatches[0],
        batches: createdBatches,
        summary: {
          total: rows.length,
          valid: totalValid,
          invalid: totalInvalid,
          locationsCreated: createdBatches.length,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
