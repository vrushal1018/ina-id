import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getBatchById, getEmployeesByBatch } from "@/lib/db";

export async function GET(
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

    const employees = await getEmployeesByBatch(batchId);
    const errorRows = employees
      .filter(
        (e) =>
          e.validation_errors.length > 0 ||
          e.generation_status === "failed"
      )
      .map((e) => ({
        row_number: e.row_number,
        employee_id: e.employee_id,
        name: e.name,
        validation_errors: e.validation_errors,
        generation_error: e.generation_error,
      }));

    const url = new URL(req.url);
    if (url.searchParams.get("format") === "csv") {
      const lines = ["row_number,employee_id,name,field,error"];
      for (const row of errorRows) {
        for (const err of row.validation_errors) {
          lines.push(
            `${row.row_number},"${row.employee_id.replace(/"/g, '""')}","${row.name.replace(/"/g, '""')}","${err.field}","${err.message.replace(/"/g, '""')}"`
          );
        }
        if (row.generation_error) {
          lines.push(
            `${row.row_number},"${row.employee_id.replace(/"/g, '""')}","${row.name.replace(/"/g, '""')}","pdf_generation","${row.generation_error.replace(/"/g, '""')}"`
          );
        }
      }
      return new NextResponse(lines.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="batch_${batchId}_errors.csv"`,
        },
      });
    }

    return NextResponse.json({ batchId, errors: errorRows });
  } catch (err) {
    return handleApiError(err);
  }
}
