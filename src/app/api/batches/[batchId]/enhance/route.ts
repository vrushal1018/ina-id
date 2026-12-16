import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  getBatchById,
  getEmployeesByBatch,
  updateBatchStatus,
  updateEmployee,
} from "@/lib/db";
import { enhancePhotoWithGemini } from "@/lib/gemini-photo";
import {
  deletePrivateFile,
  readPrivateFile,
  savePrivateFile,
} from "@/lib/storage";

export const maxDuration = 60;

export async function POST(
  _req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  try {
    await requireAuth();
    const { batchId } = await context.params;
    const batch = await getBatchById(batchId);
    if (!batch) {
      return NextResponse.json({ error: "Batch not found" }, { status: 404 });
    }

    const employees = (await getEmployeesByBatch(batchId)).filter(
      (e) => Boolean(e.photo_storage_key)
    );
    if (employees.length === 0) {
      return NextResponse.json(
        { error: "No employee photos found in this batch." },
        { status: 400 }
      );
    }

    let enhancedCount = 0;
    let failedCount = 0;
    let firstError = "";

    // Process in small concurrent batches of 3
    const CONCURRENCY = 3;
    for (let i = 0; i < employees.length; i += CONCURRENCY) {
      const chunk = employees.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(async (emp) => {
          if (!emp.photo_storage_key) return;
          try {
            const rawBuf = await readPrivateFile(emp.photo_storage_key);
            const enhanced = await enhancePhotoWithGemini(
              rawBuf,
              emp.photo_storage_key
            );
            const safeEmpId = (emp.employee_id || emp.id).replace(
              /[^a-zA-Z0-9_-]/g,
              "_"
            );
            const newPhotoKey = `batches/${batchId}/photos/${safeEmpId}_gemini${enhanced.ext}`;
            await savePrivateFile(newPhotoKey, enhanced.buffer);

            if (emp.pdf_storage_key) {
              await deletePrivateFile(emp.pdf_storage_key);
            }

            await updateEmployee(emp.id, {
              photo_storage_key: newPhotoKey,
              photo_zoom: 1.0,
              photo_offset_x: 0,
              photo_offset_y: 0,
              pdf_storage_key: null,
              generation_status:
                emp.generation_status === "completed"
                  ? "valid"
                  : emp.generation_status,
            });
            enhancedCount++;
          } catch (err) {
            failedCount++;
            if (!firstError && err instanceof Error) {
              firstError = err.message;
            }
          }
        })
      );
    }

    if (enhancedCount > 0) {
      const updatedEmps = await getEmployeesByBatch(batchId);
      const generatedCount = updatedEmps.filter(
        (e) => e.generation_status === "completed"
      ).length;
      await updateBatchStatus(batchId, {
        generated_records: generatedCount,
        status: generatedCount < batch.valid_records ? "ready" : batch.status,
      });
    }

    return NextResponse.json({
      enhanced: enhancedCount,
      failed: failedCount,
      error: enhancedCount === 0 ? firstError || "Gemini enhancement failed" : undefined,
      batch: await getBatchById(batchId),
      employees: await getEmployeesByBatch(batchId),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
