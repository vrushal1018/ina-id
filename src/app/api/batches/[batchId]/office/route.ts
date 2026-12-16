import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  getBatchById,
  getEmployeesByBatch,
  updateBatchOffice,
} from "@/lib/db";
import { OFFICE_LOCATIONS } from "@/lib/offices";
import { deletePrivateFile } from "@/lib/storage";

const schema = z.object({
  officeId: z.string().min(1),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  try {
    await requireAuth();
    const { batchId } = await context.params;
    const batch = await getBatchById(batchId);
    if (!batch) {
      return NextResponse.json({ error: "Batch not found" }, { status: 404 });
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

    const employees = await getEmployeesByBatch(batchId);
    for (const emp of employees) {
      if (emp.pdf_storage_key) {
        await deletePrivateFile(emp.pdf_storage_key);
      }
    }

    await updateBatchOffice(batchId, parsed.data.officeId);

    return NextResponse.json({
      batch: await getBatchById(batchId),
      employees: await getEmployeesByBatch(batchId),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
