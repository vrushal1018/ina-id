import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getEmployeeById } from "@/lib/db";
import { buildCardData } from "@/lib/employee-card";
import { renderIdCardHtml } from "@/lib/card-template";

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

    const cardData = await buildCardData(employee);
    const html = renderIdCardHtml(cardData, { forPreview: true });

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
