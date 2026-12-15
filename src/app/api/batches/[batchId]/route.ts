import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  deleteBatchById,
  getBatchById,
  getEmployeesByBatch,
} from "@/lib/db";
import { deleteBatchStorage } from "@/lib/storage";

export async function GET(
  _req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  try {
    await requireAuth();
    const { batchId } = await context.params;
    const batch = getBatchById(batchId);
    if (!batch) {
      return NextResponse.json({ error: "Batch not found" }, { status: 404 });
    }
    const employees = getEmployeesByBatch(batchId);
    return NextResponse.json({ batch, employees });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  try {
    await requireAuth();
    const { batchId } = await context.params;
    const batch = getBatchById(batchId);
    if (!batch) {
      return NextResponse.json({ error: "Batch not found" }, { status: 404 });
    }
    await deleteBatchStorage(batchId);
    deleteBatchById(batchId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
