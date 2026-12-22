import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { deactivateAllBatches } from "@/lib/db";

export async function POST() {
  await deactivateAllBatches();
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
