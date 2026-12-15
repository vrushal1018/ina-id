import path from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { z } from "zod";
import type { ValidationErrorItem } from "@/lib/db";
import { convertEmfToPng } from "@/lib/emf";

export const STANDARD_HEADERS = [
  "BRANCH",
  "EMPCODE",
  "EMPLOYEE NAME",
  "DOJ",
  "DOB",
  "DESIGNATION",
  "PHONE NO",
  "BLOODGROUP",
  "ADHAARNO",
  "Photo",
] as const;

export const ALLOWED_GENDERS = ["Male", "Female", "Other"] as const;

const BLOOD_GROUP_MAP: Record<string, string> = {
  "A+": "A+",
  "APOSITIVE": "A+",
  "APOS": "A+",
  "A-": "A-",
  "ANEGATIVE": "A-",
  "ANEG": "A-",
  "B+": "B+",
  "BPOSITIVE": "B+",
  "BPOS": "B+",
  "B-": "B-",
  "BNEGATIVE": "B-",
  "BNEG": "B-",
  "AB+": "AB+",
  "ABPOSITIVE": "AB+",
  "ABPOS": "AB+",
  "AB-": "AB-",
  "ABNEGATIVE": "AB-",
  "ABNEG": "AB-",
  "O+": "O+",
  "OPOSITIVE": "O+",
  "OPOS": "O+",
  "O-": "O-",
  "ONEGATIVE": "O-",
  "ONEG": "O-",
};

export async function generateExcelTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Ina TechFM ID Card System";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Employees", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "BRANCH", key: "branch", width: 14 },
    { header: "EMPCODE", key: "empcode", width: 14 },
    { header: "EMPLOYEE NAME", key: "name", width: 28 },
    { header: "DOJ", key: "doj", width: 14 },
    { header: "DOB", key: "dob", width: 14 },
    { header: "DESIGNATION", key: "designation", width: 24 },
    { header: "PHONE NO", key: "phone", width: 24 },
    { header: "BLOODGROUP", key: "bloodgroup", width: 16 },
    { header: "ADHAARNO", key: "adhaarno", width: 18 },
    { header: "Photo", key: "photo", width: 18 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FF111827" }, size: 11 };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFDCDCDC" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "left" };
  headerRow.height = 24;

  sheet.getColumn("empcode").numFmt = "@";
  sheet.getColumn("doj").numFmt = "@";
  sheet.getColumn("dob").numFmt = "@";
  sheet.getColumn("phone").numFmt = "@";
  sheet.getColumn("adhaarno").numFmt = "@";

  sheet.addRow({
    branch: "THANE",
    empcode: "17896",
    name: "SAMPLE EMPLOYEE",
    doj: "11/02/2026",
    dob: "06/01/1984",
    designation: "ELECTRICAL TECHNICIAN",
    phone: "9876543210",
    bloodgroup: "O POSITIVE",
    adhaarno: "123456789012",
    photo: "",
  });

  for (let r = 2; r <= 500; r++) {
    sheet.getCell(`H${r}`).dataValidation = {
      type: "list",
      allowBlank: false,
      formulae: [
        '"A POSITIVE,A NEGATIVE,B POSITIVE,B NEGATIVE,AB POSITIVE,AB NEGATIVE,O POSITIVE,O NEGATIVE"',
      ],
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

function parseDateValue(raw: unknown): { value: string; valid: boolean } {
  if (raw === null || raw === undefined || raw === "") {
    return { value: "", valid: false };
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return { value: formatDateDDMMYYYY(raw), valid: true };
  }

  if (typeof raw === "object" && raw !== null) {
    if ("result" in raw && (raw as { result: unknown }).result !== undefined) {
      return parseDateValue((raw as { result: unknown }).result);
    }
    if ("text" in raw) {
      return parseDateValue((raw as { text: unknown }).text);
    }
  }

  if (typeof raw === "number") {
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

  const part1 = Number(match[1]);
  const part2 = Number(match[2]);
  const year = Number(match[3]);

  // Support DD-MM-YYYY or MM/DD/YYYY (if part2 > 12, treat as MM/DD/YYYY)
  let day = part1;
  let month = part2;
  if (str.includes("/") && part2 > 12 && part1 <= 12) {
    month = part1;
    day = part2;
  }

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    year < 1900 ||
    year > 2100
  ) {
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
  if (typeof raw === "string") {
    return raw.replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
  }
  if (typeof raw === "number" || typeof raw === "boolean") {
    return String(raw).trim();
  }
  if (raw instanceof Date) {
    return formatDateDDMMYYYY(raw);
  }
  if (typeof raw === "object") {
    if ("result" in raw && (raw as { result: unknown }).result !== undefined) {
      return cellToString((raw as { result: unknown }).result);
    }
    if ("formula" in raw && typeof (raw as { formula: string }).formula === "string") {
      const f = (raw as { formula: string }).formula.trim();
      const strMatch = f.match(/^=?\s*"([^"]*)"\s*$/);
      if (strMatch) return strMatch[1].trim();
    }
    if ("text" in raw) {
      return cellToString((raw as { text: unknown }).text);
    }
    if (
      "richText" in raw &&
      Array.isArray((raw as { richText: { text: string }[] }).richText)
    ) {
      return (raw as { richText: { text: string }[] }).richText
        .map((r) => r.text)
        .join("")
        .replace(/\r?\n+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }
  }
  return String(raw).replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
}

function normalizeHeaderKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findColumn(
  headerMap: Map<string, number>,
  aliases: string[]
): number | undefined {
  for (const alias of aliases) {
    const col = headerMap.get(alias);
    if (col !== undefined) return col;
  }
  return undefined;
}

export interface EmbeddedImage {
  buffer: Buffer;
  ext: string;
}

function normalizeEmbeddedImage(buf: Buffer, extRaw: string): EmbeddedImage {
  const cleanExt = extRaw.toLowerCase();
  let ext = cleanExt === "jpeg" ? ".jpg" : cleanExt.startsWith(".") ? cleanExt : `.${cleanExt}`;
  if (ext === ".emf") {
    const png = convertEmfToPng(buf);
    if (png) {
      return { buffer: png, ext: ".png" };
    }
  }
  return { buffer: buf, ext };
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
  embeddedPhoto?: EmbeddedImage;
  errors: ValidationErrorItem[];
}

const rowSchema = z.object({
  employee_id: z.string().min(1, "EMPCODE / Employee ID is required"),
  name: z.string().min(1, "EMPLOYEE NAME is required"),
  designation: z.string().min(1, "DESIGNATION is required"),
  uid: z.string().min(1, "ADHAARNO / UID is required"),
  emergency_contact: z
    .string()
    .min(1, "PHONE NO / Emergency contact is required")
    .refine((val) => val.replace(/\D/g, "").length >= 7, {
      message: "Phone / emergency contact must contain at least 7 digits",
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
    const key = normalizeHeaderKey(cellToString(cell.value));
    if (key) headerMap.set(key, colNumber);
  });

  const empIdCol = findColumn(headerMap, ["empcode", "employeeid", "empid"]);
  const nameCol = findColumn(headerMap, ["employeename", "name", "empname"]);
  const dojCol = findColumn(headerMap, ["doj", "dateofjoining"]);
  const dobCol = findColumn(headerMap, ["dob", "dateofbirth"]);
  const desigCol = findColumn(headerMap, ["designation", "desig"]);
  const phoneCol = findColumn(headerMap, [
    "phoneno",
    "phone",
    "emergencycontact",
    "emercont",
    "mobile",
  ]);
  const bgCol = findColumn(headerMap, ["bloodgroup", "bldgrp"]);
  const uidCol = findColumn(headerMap, [
    "adhaarno",
    "aadhaarno",
    "aadharno",
    "uid",
    "aadhaar",
  ]);
  const genderCol = findColumn(headerMap, ["gender"]);
  const photoCol = findColumn(headerMap, ["photofilename", "photo"]);

  const missing: string[] = [];
  if (!empIdCol) missing.push("EMPCODE");
  if (!nameCol) missing.push("EMPLOYEE NAME");
  if (!dojCol) missing.push("DOJ");
  if (!dobCol) missing.push("DOB");
  if (!desigCol) missing.push("DESIGNATION");
  if (!phoneCol) missing.push("PHONE NO");
  if (!bgCol) missing.push("BLOODGROUP");
  if (!uidCol) missing.push("ADHAARNO");

  if (missing.length > 0) {
    return {
      rows: [],
      sheetError: `Missing required column(s): ${missing.join(", ")}`,
    };
  }

  // 1. Extract embedded images via ExcelJS
  const embeddedByRow = new Map<number, EmbeddedImage>();
  for (const img of sheet.getImages()) {
    try {
      const range = img.range as unknown as {
        tl?: { nativeRow?: number; row?: number };
        br?: { nativeRow?: number; row?: number };
      };
      const tlRow = range?.tl?.row ?? range?.tl?.nativeRow;
      if (typeof tlRow !== "number") continue;
      const brRow = range?.br?.row ?? range?.br?.nativeRow;
      const targetRow =
        typeof brRow === "number" && brRow > tlRow
          ? Math.floor((tlRow + brRow) / 2) + 1
          : Math.floor(tlRow) + 1;

      const media =
        workbook.getImage(Number(img.imageId)) ||
        (workbook as unknown as { media?: Record<string, { buffer?: Uint8Array; extension?: string }> }).media?.[
          String(img.imageId)
        ];
      if (!media || !media.buffer) continue;

      const extRaw = (media.extension || "png").toLowerCase();
      embeddedByRow.set(
        targetRow,
        normalizeEmbeddedImage(Buffer.from(media.buffer), extRaw)
      );
    } catch {
      // Skip unreadable embedded image
    }
  }

  // 2. Supplement any missing rows via direct OOXML ZIP inspection
  const zipImages = await extractEmbeddedImagesFromXlsxZip(buffer);
  for (const [rowNum, imgData] of zipImages.entries()) {
    if (!embeddedByRow.has(rowNum)) {
      embeddedByRow.set(rowNum, imgData);
    }
  }

  const parsedRows: ParsedEmployeeRow[] = [];
  const seenIds = new Map<string, number>();

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const getVal = (col?: number) => (col ? row.getCell(col).value : undefined);

    const employee_id = cellToString(getVal(empIdCol));
    const name = cellToString(getVal(nameCol));
    const dobRaw = getVal(dobCol);
    const dojRaw = getVal(dojCol);
    const designation = cellToString(getVal(desigCol));
    const emergency_contact = cellToString(getVal(phoneCol));
    const bloodGroupRaw = cellToString(getVal(bgCol));
    const uid = cellToString(getVal(uidCol));
    const genderRaw = genderCol ? cellToString(getVal(genderCol)) : "";
    const photo_filename = photoCol ? cellToString(getVal(photoCol)) : "";
    const embeddedPhoto = embeddedByRow.get(rowNumber);

    if (
      !employee_id &&
      !name &&
      !dobRaw &&
      !dojRaw &&
      !designation &&
      !uid &&
      !emergency_contact &&
      !bloodGroupRaw &&
      !photo_filename &&
      !embeddedPhoto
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

    if (employee_id) {
      const normalizedId = employee_id.toUpperCase();
      if (seenIds.has(normalizedId)) {
        errors.push({
          field: "employee_id",
          message: `Duplicate EMPCODE "${employee_id}" (first seen at row ${seenIds.get(normalizedId)})`,
        });
      } else {
        seenIds.set(normalizedId, rowNumber);
      }
    }

    const dobParsed = parseDateValue(dobRaw);
    if (!dobParsed.valid) {
      errors.push({
        field: "dob",
        message: "DOB must be a valid date",
      });
    }

    const dojParsed = parseDateValue(dojRaw);
    if (!dojParsed.valid) {
      errors.push({
        field: "doj",
        message: "DOJ must be a valid date",
      });
    }

    // Gender is optional if the sheet does not include a GENDER column
    let normalizedGender = "";
    if (genderCol && genderRaw) {
      const matchedGender = ALLOWED_GENDERS.find(
        (g) => g.toLowerCase() === genderRaw.toLowerCase()
      );
      if (!matchedGender) {
        errors.push({
          field: "gender",
          message: `Gender must be one of: ${ALLOWED_GENDERS.join(", ")}`,
        });
        normalizedGender = genderRaw;
      } else {
        normalizedGender = matchedGender;
      }
    }

    const bgKey = bloodGroupRaw.toUpperCase().replace(/[^A-Z+-]/g, "");
    const matchedBg = BLOOD_GROUP_MAP[bgKey];
    if (!matchedBg) {
      errors.push({
        field: "blood_group",
        message: `Blood group "${bloodGroupRaw}" is invalid (e.g. AB POSITIVE, O+, A-)`,
      });
    }

    parsedRows.push({
      rowNumber,
      employee_id,
      name,
      dob: dobParsed.value,
      gender: normalizedGender,
      doj: dojParsed.value,
      designation,
      uid,
      emergency_contact,
      blood_group: matchedBg || bloodGroupRaw,
      photo_filename,
      embeddedPhoto,
      errors,
    });
  });

  return { rows: parsedRows };
}

function resolveZipTarget(baseFile: string, target: string): string {
  const cleanTarget = target.replace(/^\/+/, "");
  if (cleanTarget.startsWith("xl/")) return cleanTarget;
  const baseDir = path.posix.dirname(baseFile);
  return path.posix.normalize(path.posix.join(baseDir, cleanTarget));
}

function parseRelationships(xml: string): Map<string, string> {
  const rels = new Map<string, string>();
  const relRegex = /<Relationship\b[^>]*>/gi;
  for (const match of xml.match(relRegex) || []) {
    const idMatch = match.match(/Id="([^"]+)"/i);
    const targetMatch = match.match(/Target="([^"]+)"/i);
    if (idMatch && targetMatch) {
      rels.set(idMatch[1], targetMatch[1]);
    }
  }
  return rels;
}

async function extractEmbeddedImagesFromXlsxZip(
  buffer: Buffer
): Promise<Map<number, EmbeddedImage>> {
  const result = new Map<number, EmbeddedImage>();
  try {
    const zip = await JSZip.loadAsync(buffer);

    // Strategy A: Classic OOXML drawings (xl/drawings/drawing*.xml)
    const drawingFiles = Object.keys(zip.files).filter((f) =>
      /^xl\/drawings\/drawing\d*\.xml$/i.test(f)
    );

    for (const drawingPath of drawingFiles) {
      const drawingXml = await zip.file(drawingPath)?.async("text");
      if (!drawingXml) continue;

      const relsPath = drawingPath.replace(
        /^xl\/drawings\/([^/]+)$/,
        "xl/drawings/_rels/$1.rels"
      );
      const relsXml = await zip.file(relsPath)?.async("text");
      if (!relsXml) continue;
      const rels = parseRelationships(relsXml);

      const anchorRegex =
        /<(?:xdr:)?(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/(?:xdr:)?(?:twoCellAnchor|oneCellAnchor)>/gi;
      for (const anchor of drawingXml.match(anchorRegex) || []) {
        const fromRowMatch = anchor.match(
          /<(?:xdr:)?from>[\s\S]*?<(?:xdr:)?row>(\d+)<\/(?:xdr:)?row>/i
        );
        if (!fromRowMatch) continue;
        const fromRow = Number(fromRowMatch[1]);

        const toRowMatch = anchor.match(
          /<(?:xdr:)?to>[\s\S]*?<(?:xdr:)?row>(\d+)<\/(?:xdr:)?row>/i
        );
        const toRow = toRowMatch ? Number(toRowMatch[1]) : fromRow;
        const targetRow =
          toRow > fromRow
            ? Math.floor((fromRow + toRow) / 2) + 1
            : fromRow + 1;

        const embedMatch = anchor.match(/r:embed="([^"]+)"/i);
        if (!embedMatch) continue;

        const relTarget = rels.get(embedMatch[1]);
        if (!relTarget) continue;

        const mediaPath = resolveZipTarget(drawingPath, relTarget);
        const mediaFile = zip.file(mediaPath);
        if (!mediaFile) continue;

        const imgBuf = await mediaFile.async("nodebuffer");
        const ext = path.posix.extname(mediaPath).toLowerCase() || ".png";
        result.set(targetRow, normalizeEmbeddedImage(imgBuf, ext));
      }
    }

    if (result.size > 0) return result;

    // Strategy B: Excel 365 "Place in Cell" images (xl/richData + vm="..." in sheet)
    const richValXml = await zip
      .file("xl/richData/rdrichvalue.xml")
      ?.async("text");
    const richRelXml = await zip
      .file("xl/richData/richValueRel.xml")
      ?.async("text");
    const richRelsXml = await zip
      .file("xl/richData/_rels/richValueRel.xml.rels")
      ?.async("text");
    const sheetXml = await zip.file("xl/worksheets/sheet1.xml")?.async("text");

    if (richValXml && richRelXml && richRelsXml && sheetXml) {
      const richRels = parseRelationships(richRelsXml);
      const relIdOrder: string[] = [];
      for (const m of richRelXml.matchAll(/<rel\b[^>]*r:id="([^"]+)"/gi)) {
        relIdOrder.push(m[1]);
      }

      const rvToRelIdx: number[] = [];
      for (const rv of richValXml.matchAll(/<rv\b[\s\S]*?<\/rv>/gi)) {
        const firstVal = rv[0].match(/<v>(\d+)<\/v>/i);
        rvToRelIdx.push(firstVal ? Number(firstVal[1]) : -1);
      }

      for (const cellMatch of sheetXml.matchAll(
        /<c\b[^>]*r="[A-Z]+(\d+)"[^>]*\bvm="(\d+)"[^>]*>/gi
      )) {
        const rowNumber = Number(cellMatch[1]);
        const vmIdx = Number(cellMatch[2]) - 1; // 1-based vm
        const relIdx = rvToRelIdx[vmIdx];
        if (relIdx === undefined || relIdx < 0) continue;
        const rId = relIdOrder[relIdx];
        const relTarget = rId ? richRels.get(rId) : undefined;
        if (!relTarget) continue;

        const mediaPath = resolveZipTarget(
          "xl/richData/richValueRel.xml",
          relTarget
        );
        const mediaFile = zip.file(mediaPath);
        if (!mediaFile) continue;

        const imgBuf = await mediaFile.async("nodebuffer");
        const ext = path.posix.extname(mediaPath).toLowerCase() || ".png";
        result.set(rowNumber, { buffer: imgBuf, ext });
      }
    }
  } catch {
    // Ignore zip fallback errors
  }
  return result;
}
