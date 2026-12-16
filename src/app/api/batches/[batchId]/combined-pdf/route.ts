import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getBatchById, getEmployeesByBatch } from "@/lib/db";
import { buildCardData } from "@/lib/employee-card";
import { generateCombinedCardsPdf } from "@/lib/pdf-generator";

export const maxDuration = 60;

export async function GET(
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
      (e) => Boolean(e.employee_id || e.name)
    );
    if (employees.length === 0) {
      return NextResponse.json(
        { error: "No employee records available in this batch." },
        { status: 400 }
      );
    }

    const cardDataList = await Promise.all(employees.map(buildCardData));
    const pdfBuffer = await generateCombinedCardsPdf(
      cardDataList,
      `${batch.batch_name} — Printable ID Cards`
    );

    const safeName = batch.batch_name
      .trim()
      .replace(/\s+/g, "_")
      .replace(/[^a-zA-Z0-9_-]/g, "");

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeName || "Batch"}_Combined_ID_Cards.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
