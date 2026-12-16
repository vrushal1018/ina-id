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
import { OFFICE_LOCATIONS } from "@/lib/offices";
import { deletePrivateFile } from "@/lib/storage";

const schema = z.object({
  officeId: z.string().min(1),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    await requireAuth();
    const { employeeId } = await context.params;
    const employee = await getEmployeeById(employeeId);
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (
      !parsed.success ||
      !OFFICE_LOCATIONS.some((o) => o.id === parsed.data.officeId)
    ) {
      return NextResponse.json(
        { error: "Invalid office location selected." },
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

    await updateEmployee(employee.id, {
      office_id: parsed.data.officeId,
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
