import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { listAllEmployees } from "@/lib/db";

export async function GET() {
  try {
    await requireAuth();
    const employees = await listAllEmployees();
    return NextResponse.json({ employees });
  } catch (err) {
    return handleApiError(err);
  }
}
