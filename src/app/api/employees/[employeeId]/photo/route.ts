import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  getBatchById,
  getEmployeeById,
  getEmployeesByBatch,
  updateBatchStatus,
  updateEmployee,
} from "@/lib/db";
import { deletePrivateFile } from "@/lib/storage";

const photoAdjustSchema = z.object({
  zoom: z.number().min(0.8).max(2.5),
  offsetX: z.number().min(-50).max(50),
  offsetY: z.number().min(-50).max(50),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    await requireAuth();
    const { employeeId } = await context.params;
    const employee = getEmployeeById(employeeId);
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = photoAdjustSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid photo adjustment values." },
        { status: 400 }
      );
    }

    if (employee.pdf_storage_key) {
      await deletePrivateFile(employee.pdf_storage_key);
    }

    const nextStatus =
      employee.generation_status === "completed"
        ? "valid"
        : employee.generation_status;

    updateEmployee(employee.id, {
      photo_zoom: Number(parsed.data.zoom.toFixed(2)),
      photo_offset_x: Number(parsed.data.offsetX.toFixed(1)),
      photo_offset_y: Number(parsed.data.offsetY.toFixed(1)),
      pdf_storage_key: null,
      generation_status: nextStatus,
    });

    // Keep batch generated count & status in sync if a completed PDF was invalidated
    const batch = getBatchById(employee.batch_id);
    if (batch && employee.generation_status === "completed") {
      const allEmps = getEmployeesByBatch(employee.batch_id);
      const generatedCount = allEmps.filter(
        (e) => e.generation_status === "completed"
      ).length;
      updateBatchStatus(employee.batch_id, {
        generated_records: generatedCount,
        status: generatedCount < batch.valid_records ? "ready" : batch.status,
      });
    }

    const updated = getEmployeeById(employee.id);
    return NextResponse.json({ employee: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
