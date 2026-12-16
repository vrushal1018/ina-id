import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getEmployeeById, updateEmployee } from "@/lib/db";
import { buildCardData, formatPdfFilename } from "@/lib/employee-card";
import { generateEmployeeCardPdf } from "@/lib/pdf-generator";
import { fileExists, readPrivateFile, savePrivateFile } from "@/lib/storage";

export const maxDuration = 60;

export async function GET(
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

    let pdfBuffer: Buffer | null = null;
    if (
      employee.pdf_storage_key &&
      (await fileExists(employee.pdf_storage_key))
    ) {
      pdfBuffer = await readPrivateFile(employee.pdf_storage_key);
    } else if (employee.employee_id || employee.name) {
      const cardData = await buildCardData(employee);
      pdfBuffer = await generateEmployeeCardPdf(cardData);
      const filename = formatPdfFilename(employee);
      const pdfStorageKey = `batches/${employee.batch_id}/pdfs/${filename}`;
      await savePrivateFile(pdfStorageKey, pdfBuffer);
      await updateEmployee(employee.id, {
        pdf_storage_key: pdfStorageKey,
        generation_status: "completed",
        generation_error: null,
      });
    } else {
      return NextResponse.json(
        { error: "Cannot generate PDF for a record with validation errors." },
        { status: 400 }
      );
    }

    const downloadName = formatPdfFilename(employee);
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${downloadName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
