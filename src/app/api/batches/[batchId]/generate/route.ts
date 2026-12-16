import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  getBatchById,
  getEmployeesByBatch,
  updateBatchStatus,
  updateEmployee,
} from "@/lib/db";
import { buildCardData, formatPdfFilename } from "@/lib/employee-card";
import { generateEmployeeCardPdf, withPdfBrowser } from "@/lib/pdf-generator";
import { savePrivateFile } from "@/lib/storage";

export const maxDuration = 60;

export async function POST(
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

    if (batch.status === "processing") {
      return NextResponse.json(
        { error: "Batch generation is already in progress." },
        { status: 409 }
      );
    }

    let retryOnly = false;
    let force = false;
    try {
      const body = await req.json();
      retryOnly = Boolean(body?.retryOnly);
      force = Boolean(body?.force);
    } catch {
      // Optional JSON body
    }

    if (batch.status === "completed" && !retryOnly && !force) {
      return NextResponse.json(
        {
          error:
            "This batch is already completed. Use retry or regenerate to run again.",
        },
        { status: 409 }
      );
    }

    const employees = await getEmployeesByBatch(batchId);
    const targets = employees.filter((emp) => {
      if (!emp.employee_id && !emp.name) return false;
      if (retryOnly) {
        return (
          emp.generation_status === "failed" ||
          emp.generation_status === "valid" ||
          emp.generation_status === "invalid"
        );
      }
      if (force) return true;
      return emp.generation_status !== "completed";
    });

    if (targets.length === 0) {
      return NextResponse.json(
        { error: "No eligible valid records to generate." },
        { status: 400 }
      );
    }

    await updateBatchStatus(batchId, { status: "processing" });

    let completedCount = employees.filter(
      (e) => e.generation_status === "completed" && !force
    ).length;
    let failedCount = employees.filter(
      (e) => e.validation_errors.length > 0
    ).length;

    await withPdfBrowser(async (browser) => {
      for (const emp of targets) {
        await updateEmployee(emp.id, {
          generation_status: "processing",
          generation_error: null,
        });

        try {
          const cardData = await buildCardData(emp);
          const pdfBuffer = await generateEmployeeCardPdf(cardData, browser);
          const filename = formatPdfFilename(emp);
          const pdfStorageKey = `batches/${batchId}/pdfs/${filename}`;
          await savePrivateFile(pdfStorageKey, pdfBuffer);

          await updateEmployee(emp.id, {
            pdf_storage_key: pdfStorageKey,
            generation_status: "completed",
            generation_error: null,
          });
          completedCount++;
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "PDF rendering failed";
          await updateEmployee(emp.id, {
            generation_status: "failed",
            generation_error: msg,
          });
          failedCount++;
        }

        await updateBatchStatus(batchId, {
          generated_records: completedCount,
          failed_records: failedCount,
        });
      }
    });

    const finalStatus = completedCount > 0 ? "completed" : "failed";
    await updateBatchStatus(batchId, {
      status: finalStatus,
      generated_records: completedCount,
      failed_records: failedCount,
      completed_at: new Date().toISOString(),
    });

    const updatedBatch = await getBatchById(batchId);
    const updatedEmployees = await getEmployeesByBatch(batchId);

    return NextResponse.json({
      batch: updatedBatch,
      employees: updatedEmployees,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
