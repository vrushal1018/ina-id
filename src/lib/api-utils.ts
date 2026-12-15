import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";

export function handleApiError(err: unknown) {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const message =
    err instanceof Error ? err.message : "An unexpected error occurred";
  return NextResponse.json({ error: message }, { status: 500 });
}
