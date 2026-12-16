import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { listAllEmployees } from "@/lib/db";
import { buildCardData } from "@/lib/employee-card";
import { generateCombinedCardsPdf } from "@/lib/pdf-generator";

export const maxDuration = 60;

export async function GET() {
  try {
    await requireAuth();
    const employees = (await listAllEmployees()).filter(
      (e) => Boolean(e.employee_id || e.name)
    );
    if (employees.length === 0) {
      return NextResponse.json(
        { error: "No employee records available." },
        { status: 400 }
      );
    }

    const cardDataList = await Promise.all(employees.map(buildCardData));
    const pdfBuffer = await generateCombinedCardsPdf(
      cardDataList,
      "Ina TechFM — All Employee ID Cards"
    );

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="Ina_TechFM_All_Combined_ID_Cards.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
