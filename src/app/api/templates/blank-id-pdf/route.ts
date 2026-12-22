import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { OFFICE_LOCATIONS, getOfficeById } from "@/lib/offices";
import { generateCombinedCardsPdf } from "@/lib/pdf-generator";
import type { CardEmployeeData } from "@/lib/card-template";

export async function GET(req: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const officeId = searchParams.get("officeId") || "all";

    const targetOffices =
      officeId === "all" ? OFFICE_LOCATIONS : [getOfficeById(officeId)];

    const blankCards: CardEmployeeData[] = targetOffices.map((office) => ({
      employee_id: "",
      name: "",
      dob: "",
      gender: "",
      doj: "",
      designation: "",
      uid: "",
      emergency_contact: "",
      blood_group: "",
      photoDataUrl: null,
      officeAddress: office.address,
      blank: true,
    }));

    const title =
      officeId === "all"
        ? "Ina TechFM — Blank ID Cards (All Locations)"
        : `Ina TechFM — Blank ID Card (${targetOffices[0].city})`;

    const pdfBuf = await generateCombinedCardsPdf(blankCards, title);
    const filename =
      officeId === "all"
        ? "Ina_TechFM_Blank_ID_Cards_All_Locations.pdf"
        : `Ina_TechFM_Blank_ID_Card_${targetOffices[0].city.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

