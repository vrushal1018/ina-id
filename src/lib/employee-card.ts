import path from "node:path";
import type { EmployeeRecord } from "@/lib/db";
import { readPrivateFile } from "@/lib/storage";
import type { CardEmployeeData } from "@/lib/card-template";

function mimeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

export async function buildCardData(
  employee: EmployeeRecord
): Promise<CardEmployeeData> {
  let photoDataUrl: string | null = null;
  if (employee.photo_storage_key) {
    try {
      const buf = await readPrivateFile(employee.photo_storage_key);
      const mime = mimeFromExt(employee.photo_storage_key);
      photoDataUrl = `data:${mime};base64,${buf.toString("base64")}`;
    } catch {
      photoDataUrl = null;
    }
  }

  return {
    employee_id: employee.employee_id,
    name: employee.name,
    dob: employee.dob,
    gender: employee.gender,
    doj: employee.doj,
    designation: employee.designation,
    uid: employee.uid,
    emergency_contact: employee.emergency_contact,
    blood_group: employee.blood_group,
    photoDataUrl,
  };
}

export function formatPdfFilename(employee: EmployeeRecord): string {
  const safeId = (employee.employee_id || "EMP").replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeName = (employee.name || "Employee")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_-]/g, "");
  return `${safeId}_${safeName || "Employee"}_ID_Card.pdf`;
}
