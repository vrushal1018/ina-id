import ExcelJS from "exceljs";
import { z } from "zod";
import type { ValidationErrorItem } from "@/lib/db";

export const EXCEL_HEADERS = [
  "employee_id",
  "name",
  "dob",
  "gender",
  "doj",
  "designation",
  "uid",
  "emergency_contact",
  "blood_group",
  "photo_filename",
] as const;

export const ALLOWED_GENDERS = ["Male", "Female", "Other"] as const;
export const ALLOWED_BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const;

export async function generateExcelTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Ina TechFM ID Card System";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Employees", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "employee_id", key: "employee_id", width: 16 },
    { header: "name", key: "name", width: 26 },
    { header: "dob", key: "dob", width: 14 },
    { header: "gender", key: "gender", width: 12 },
    { header: "doj", key: "doj", width: 14 },
    { header: "designation", key: "designation", width: 24 },
    { header: "uid", key: "uid", width: 18 },
    { header: "emergency_contact", key: "emergency_contact", width: 20 },
    { header: "blood_group", key: "blood_group", width: 14 },
    { header: "photo_filename", key: "photo_filename", width: 22 },
  ];

  // Style header row
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0088C6" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "left" };
  headerRow.height = 24;

  // Format date and text columns so Excel preserves DD-MM-YYYY and leading zeroes
  sheet.getColumn("dob").numFmt = "@";
  sheet.getColumn("doj").numFmt = "@";
  sheet.getColumn("emergency_contact").numFmt = "@";
  sheet.getColumn("uid").numFmt = "@";

  // Add sample row
  sheet.addRow({
    employee_id: "INA001",
    name: "Sample Employee",
    dob: "15-08-1998",
    gender: "Male",
    doj: "01-12-2026",
    designation: "Facility Executive",
    uid: "INA-UID-001",
    emergency_contact: "9876543210",
    blood_group: "O+",
    photo_filename: "INA001.jpg",
  });

  // Add dropdown validations for rows 2..500
  for (let r = 2; r <= 500; r++) {
    sheet.getCell(`D${r}`).dataValidation = {
      type: "list",
      allowBlank: false,
      formulae: ['"Male,Female,Other"'],
      showErrorMessage: true,
      errorTitle: "Invalid Gender",
      error: "Please select Male, Female, or Other.",
    };
    sheet.getCell(`I${r}`).dataValidation = {
      type: "list",
      allowBlank: false,
      formulae: ['"A+,A-,B+,B-,AB+,AB-,O+,O-"'],
      showErrorMessage: true,
      errorTitle: "Invalid Blood Group",
      error: "Please select a valid blood group from the list.",
    };
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function formatDateDDMMYYYY(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = date.getUTCFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function parseDateString(raw: unknown): { value: string; valid: boolean } {
  if (raw === null || raw === undefined || raw === "") {
    return { value: "", valid: false };
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return { value: formatDateDDMMYYYY(raw), valid: true };
  }

  // ExcelJS rich text or formula result
  if (typeof raw === "object" && raw !== null) {
    if ("result" in raw) {
      return parseDateString((raw as { result: unknown }).result);
    }
    if ("text" in raw) {
      return parseDateString((raw as { text: unknown }).text);
    }
  }

  if (typeof raw === "number") {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const utcValue = utcDays * 86400 * 1000;
    const date = new Date(utcValue);
    if (!Number.isNaN(date.getTime())) {
      return { value: formatDateDDMMYYYY(date), valid: true };
    }
    return { value: String(raw), valid: false };
  }

  const str = String(raw).trim();
  const match = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!match) {
    return { value: str, valid: false };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return { value: str, valid: false };
  }

  const checkDate = new Date(Date.UTC(year, month - 1, day));
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day
  ) {
    return { value: str, valid: false };
  }

  return {
    value: `${String(day).padStart(2, "0")}-${String(month).padStart(2, "0")}-${year}`,
    valid: true,
  };
}

function cellToString(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "string") return raw.trim();
  if (typeof raw === "number" || typeof raw === "boolean") {
    return String(raw).trim();
  }
  if (raw instanceof Date) {
    return formatDateDDMMYYYY(raw);
  }
  if (typeof raw === "object") {
    if ("text" in raw) return String((raw as { text: unknown }).text || "").trim();
    if ("richText" in raw && Array.isArray((raw as { richText: { text: string }[] }).richText)) {
      return (raw as { richText: { text: string }[] }).richText
        .map((r) => r.text)
        .join("")
        .trim();
    }
    if ("result" in raw) return cellToString((raw as { result: unknown }).result);
  }
  return String(raw).trim();
}

export interface ParsedEmployeeRow {
  rowNumber: number;
  employee_id: string;
  name: string;
  dob: string;
  gender: string;
  doj: string;
  designation: string;
  uid: string;
  emergency_contact: string;
  blood_group: string;
  photo_filename: string;
  errors: ValidationErrorItem[];
}

const rowSchema = z.object({
  employee_id: z.string().min(1, "Employee ID is required"),
  name: z.string().min(1, "Employee name is required"),
  designation: z.string().min(1, "Designation is required"),
  uid: z.string().min(1, "UID is required"),
  emergency_contact: z
    .string()
    .min(1, "Emergency contact is required")
    .refine((val) => val.replace(/\D/g, "").length >= 7, {
      message: "Emergency contact must contain at least 7 digits",
    }),
});

export async function parseAndValidateExcel(
  buffer: Buffer
): Promise<{ rows: ParsedEmployeeRow[]; sheetError?: string }> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

  const sheet =
    workbook.getWorksheet("Employees") || workbook.worksheets[0];

  if (!sheet) {
    return { rows: [], sheetError: "No worksheet found in the Excel file." };
  }

  const headerRow = sheet.getRow(1);
  const headerMap = new Map<string, number>();
  headerRow.eachCell((cell, colNumber) => {
    const key = cellToString(cell.value).toLowerCase().replace(/\s+/g, "_");
    if (key) headerMap.set(key, colNumber);
  });

  const missingHeaders = EXCEL_HEADERS.filter((h) => !headerMap.has(h));
  if (missingHeaders.length > 0) {
    return {
      rows: [],
      sheetError: `Missing required column(s): ${missingHeaders.join(", ")}`,
    };
  }

  const parsedRows: ParsedEmployeeRow[] = [];
  const seenIds = new Map<string, number>();

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const getVal = (key: string) => {
      const col = headerMap.get(key);
      return col ? row.getCell(col).value : undefined;
    };

    const employee_id = cellToString(getVal("employee_id"));
    const name = cellToString(getVal("name"));
    const dobRaw = getVal("dob");
    const genderRaw = cellToString(getVal("gender"));
    const dojRaw = getVal("doj");
    const designation = cellToString(getVal("designation"));
    const uid = cellToString(getVal("uid"));
    const emergency_contact = cellToString(getVal("emergency_contact"));
    const bloodGroupRaw = cellToString(getVal("blood_group"));
    const photo_filename = cellToString(getVal("photo_filename"));

    // Skip completely empty trailing rows
    if (
      !employee_id &&
      !name &&
      !dobRaw &&
      !genderRaw &&
      !dojRaw &&
      !designation &&
      !uid &&
      !emergency_contact &&
      !bloodGroupRaw &&
      !photo_filename
    ) {
      return;
    }

    const errors: ValidationErrorItem[] = [];

    const baseCheck = rowSchema.safeParse({
      employee_id,
      name,
      designation,
      uid,
      emergency_contact,
    });
    if (!baseCheck.success) {
      for (const issue of baseCheck.error.issues) {
        errors.push({
          field: String(issue.path[0] || "row"),
          message: issue.message,
        });
      }
    }

    // Duplicate employee_id check within batch
    if (employee_id) {
      const normalizedId = employee_id.toUpperCase();
      if (seenIds.has(normalizedId)) {
        errors.push({
          field: "employee_id",
          message: `Duplicate employee_id "${employee_id}" (first seen at row ${seenIds.get(normalizedId)})`,
        });
      } else {
        seenIds.set(normalizedId, rowNumber);
      }
    }

    // Date validations
    const dobParsed = parseDateString(dobRaw);
    if (!dobParsed.valid) {
      errors.push({
        field: "dob",
        message: "DOB must be a valid date in DD-MM-YYYY format",
      });
    }

    const dojParsed = parseDateString(dojRaw);
    if (!dojParsed.valid) {
      errors.push({
        field: "doj",
        message: "DOJ must be a valid date in DD-MM-YYYY format",
      });
    }

    // Gender normalization
    const matchedGender = ALLOWED_GENDERS.find(
      (g) => g.toLowerCase() === genderRaw.toLowerCase()
    );
    if (!matchedGender) {
      errors.push({
        field: "gender",
        message: `Gender must be one of: ${ALLOWED_GENDERS.join(", ")}`,
      });
    }

    // Blood group normalization
    const normalizedBg = bloodGroupRaw.toUpperCase().replace(/\s+/g, "");
    const matchedBg = ALLOWED_BLOOD_GROUPS.find((bg) => bg === normalizedBg);
    if (!matchedBg) {
      errors.push({
        field: "blood_group",
        message: `Blood group must be one of: ${ALLOWED_BLOOD_GROUPS.join(", ")}`,
      });
    }

    parsedRows.push({
      rowNumber,
      employee_id,
      name,
      dob: dobParsed.value,
      gender: matchedGender || genderRaw,
      doj: dojParsed.value,
      designation,
      uid,
      emergency_contact,
      blood_group: matchedBg || bloodGroupRaw,
      photo_filename,
      errors,
    });
  });

  return { rows: parsedRows };
}
