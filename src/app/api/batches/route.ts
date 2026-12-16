     import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  createBatch,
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

const MAX_EXCEL_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_ZIP_BYTES = 100 * 1024 * 1024; // 100MB

export async function GET() {
  try {
    await requireAuth();
    const batches = listBatches();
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
      const zipBuf = Buffer.from(await photosZip.arrayBuffer());
      photoMap = await extractPhotosFromZip(zipBuf);
    }

    const excelBuf = Buffer.from(await excelFile.arrayBuffer());
    const { rows, sheetError } = await parseAndValidateExcel(excelBuf);

    if (sheetError) {
      return NextResponse.json({ error: sheetError }, { status: 400 });
    }

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "The uploaded Excel sheet contains no employee rows." },
        { status: 400 }
      );
    }

    const batchId = crypto.randomUUID();
    const batchName =
      typeof batchNameInput === "string" && batchNameInput.trim()
        ? batchNameInput.trim()
        : path.basename(excelFile.name, excelExt);

    // Save source excel in private storage
    await savePrivateFile(`batches/${batchId}/source.xlsx`, excelBuf);

    let validCount = 0;
    let invalidCount = 0;

    const employeeRecords: Omit<EmployeeRecord, "created_at" | "updated_at">[] =
      [];

    for (const row of rows) {
      const errors: ValidationErrorItem[] = [...row.errors];
      const safeEmpId = (row.employee_id || `row_${row.rowNumber}`).replace(
        /[^a-zA-Z0-9_-]/g,
        "_"
      );

      let photoStorageKey: string | null = null;
      let resolvedPhotoName = row.photo_filename;

      if (row.embeddedPhoto) {
        photoStorageKey = `batches/${batchId}/photos/${safeEmpId}${row.embeddedPhoto.ext}`;
        await savePrivateFile(photoStorageKey, row.embeddedPhoto.buffer);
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
          await savePrivateFile(photoStorageKey, matchedPhoto.buffer);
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
        photo_zoom: 1.05,
        photo_offset_x: 0,
        photo_offset_y: 0,
        office_id: row.office_id,
        pdf_storage_key: null,
        generation_status: isValid ? "valid" : "invalid",
        generation_error: null,
        validation_errors: errors,
      });
    }

    // Determine primary office_id for the batch from the uploaded sheet's BRANCH/LOCATION column
    const officeCounts = new Map<string, number>();
    for (const r of rows) {
      officeCounts.set(r.office_id, (officeCounts.get(r.office_id) || 0) + 1);
    }
    let primaryOfficeId = "mumbai-hq";
    let maxCount = 0;
    for (const [oid, cnt] of officeCounts.entries()) {
      if (cnt > maxCount) {
        maxCount = cnt;
        primaryOfficeId = oid;
      }
    }

    const batch = createBatch({
      id: batchId,
      batchName,
      uploadedBy: session.sub,
      sourceFileName: excelFile.name,
      totalRecords: rows.length,
      validRecords: validCount,
      failedRecords: invalidCount,
      officeId: primaryOfficeId,
      status: validCount > 0 ? "ready" : "failed",
    });

    insertEmployees(employeeRecords);

    return NextResponse.json(
      {
        batch,
        summary: {
          total: rows.length,
          valid: validCount,
          invalid: invalidCount,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
