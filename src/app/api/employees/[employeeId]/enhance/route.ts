import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  getBatchById,
  getEmployeeById,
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
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    await requireAuth();
    const { employeeId } = await context.params;
    const employee = await getEmployeeById(employeeId);
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }
    if (!employee.photo_storage_key) {
      return NextResponse.json(
        { error: "This employee does not have a photo to enhance." },
        { status: 400 }
      );
    }

    const rawBuf = await readPrivateFile(employee.photo_storage_key);
    const enhanced = await enhancePhotoWithGemini(
      rawBuf,
      employee.photo_storage_key
    );

    const safeEmpId = (employee.employee_id || employee.id).replace(
      /[^a-zA-Z0-9_-]/g,
      "_"
    );
    const newPhotoKey = `batches/${employee.batch_id}/photos/${safeEmpId}_gemini${enhanced.ext}`;
    await savePrivateFile(newPhotoKey, enhanced.buffer);

    if (employee.pdf_storage_key) {
      await deletePrivateFile(employee.pdf_storage_key);
    }

    const nextStatus =
      employee.generation_status === "completed"
        ? "valid"
        : employee.generation_status;

    await updateEmployee(employee.id, {
      photo_storage_key: newPhotoKey,
      photo_zoom: 1.0,
      photo_offset_x: 0,
      photo_offset_y: 0,
      pdf_storage_key: null,
      generation_status: nextStatus,
    });

    const batch = await getBatchById(employee.batch_id);
    if (batch && employee.generation_status === "completed") {
      const allEmps = await getEmployeesByBatch(employee.batch_id);
      const generatedCount = allEmps.filter(
        (e) => e.generation_status === "completed"
      ).length;
      await updateBatchStatus(employee.batch_id, {
        generated_records: generatedCount,
        status: generatedCount < batch.valid_records ? "ready" : batch.status,
      });
    }

    return NextResponse.json({ employee: await getEmployeeById(employee.id) });
  } catch (err) {
    return handleApiError(err);
  }
}
