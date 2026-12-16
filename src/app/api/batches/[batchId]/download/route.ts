import JSZip from "jszip";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getBatchById, getEmployeesByBatch } from "@/lib/db";
import { formatPdfFilename } from "@/lib/employee-card";
import { readPrivateFile } from "@/lib/storage";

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
      (e) => e.generation_status === "completed" && e.pdf_storage_key
    );

    if (employees.length === 0) {
      return NextResponse.json(
        { error: "No generated PDFs available in this batch." },
        { status: 404 }
      );
    }

    const zip = new JSZip();
    for (const emp of employees) {
      if (!emp.pdf_storage_key) continue;
      try {
        const pdfBuf = await readPrivateFile(emp.pdf_storage_key);
        zip.file(formatPdfFilename(emp), pdfBuf);
      } catch {
        // Skip missing file
      }
    }

    const zipBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });

    const safeBatchName = batch.batch_name
      .trim()
      .replace(/\s+/g, "_")
      .replace(/[^a-zA-Z0-9_-]/g, "");

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${safeBatchName || "batch"}_ID_Cards.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
