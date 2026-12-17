import path from "node:path";
import type { EmployeeRecord } from "@/lib/db";
import { readPrivateFile } from "@/lib/storage";
import { convertEmfToPng } from "@/lib/emf";
import { convertImageToWhiteBgPng } from "@/lib/photo-bg";
import { getOfficeById } from "@/lib/offices";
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
      let buf = await readPrivateFile(employee.photo_storage_key);
      let mime = mimeFromExt(employee.photo_storage_key);
      const ext = path.extname(employee.photo_storage_key).toLowerCase();
      if (ext === ".emf") {
        const png = convertEmfToPng(buf);
        if (png) {
          buf = png;
          mime = "image/png";
        }
      } else if (ext !== ".png") {
        const whiteBgPng = convertImageToWhiteBgPng(buf, mime);
        if (whiteBgPng) {
          buf = whiteBgPng;
          mime = "image/png";
        }
      }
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
    photoZoom: employee.photo_zoom,
    photoOffsetX: employee.photo_offset_x,
    photoOffsetY: employee.photo_offset_y,
    photoRotation: employee.photo_rotation,
    officeAddress: getOfficeById(employee.office_id).address,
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
