import fs from "node:fs";
import path from "node:path";

export interface CardEmployeeData {
  employee_id: string;
  name: string;
  dob: string;
  gender: string;
  doj: string;
  designation: string;
  uid: string;
  emergency_contact: string;
  blood_group: string;
  photoDataUrl?: string | null;
  photoZoom?: number;
  photoOffsetX?: number;
  photoOffsetY?: number;
  photoRotation?: number;
  officeAddress?: string;
  blank?: boolean;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let cachedWhiteLogoDataUrl: string | null = null;
let cachedStampDataUrl: string | null = null;
let cachedPoppinsCss: string | null = null;

function getPoppinsFontFaceCss(): string {
  if (!cachedPoppinsCss) {
    const weights = [400, 500, 600, 700, 800];
    const rules: string[] = [];
    for (const w of weights) {
      const fontPath = path.join(
        process.cwd(),
        "src",
        "assets",
        "fonts",
        `poppins-${w}.woff2`
      );
      if (fs.existsSync(fontPath)) {
        const b64 = fs.readFileSync(fontPath).toString("base64");
        rules.push(`@font-face {
      font-family: "Poppins";
      font-style: normal;
      font-weight: ${w};
      font-display: swap;
      src: url("data:font/woff2;base64,${b64}") format("woff2");
    }`);
      }
    }
    cachedPoppinsCss = rules.join("\n");
  }
  return cachedPoppinsCss;
}

function getWhiteLogoHtml(): string {
  if (!cachedWhiteLogoDataUrl) {
    const logoPath = path.join(
      process.cwd(),
      "src",
      "assets",
      "ina-logo-white.png"
    );
    const buf = fs.readFileSync(logoPath);
    cachedWhiteLogoDataUrl = `data:image/png;base64,${buf.toString("base64")}`;
  }
  return `<img src="${cachedWhiteLogoDataUrl}" alt="Ina TechFM" class="header-logo" />`;
}

function getStampHtml(): string {
  if (!cachedStampDataUrl) {
    const stampPath = path.join(process.cwd(), "src", "assets", "ina-stamp.png");
    const buf = fs.readFileSync(stampPath);
    cachedStampDataUrl = `data:image/png;base64,${buf.toString("base64")}`;
  }
  return `<img src="${cachedStampDataUrl}" alt="Authorised Stamp" class="auth-stamp" />`;
}

// Stylized Ina 'i' mark matching the official Ina TechFM 'i' geometry
const INA_MARK_SVG = (fill: string) => `
<svg viewBox="0 0 64 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <circle cx="43" cy="14.5" r="11.5" fill="${fill}" />
  <path d="M2 28.5 L34 28.5 L56 47.5 L56 94 L35 94 L35 55.5 L2 28.5 Z" fill="${fill}" />
</svg>
`;

function renderCardPairMarkup(employee: CardEmployeeData): string {
  const zoom = employee.photoZoom ?? 1;
  const offsetX = employee.photoOffsetX ?? 0;
  const offsetY = employee.photoOffsetY ?? 0;
  const rotation = employee.photoRotation ?? 0;

  const isBlank = Boolean(employee.blank);
  const photoBlock = isBlank
    ? ""
    : employee.photoDataUrl
      ? `<img src="${employee.photoDataUrl}" alt="${escapeHtml(employee.name)}" class="photo-img" style="transform: translate(${offsetX}%, ${offsetY}%) rotate(${rotation}deg) scale(${zoom}); transform-origin: center center;" />`
      : `<div class="photo-placeholder">PHOTO</div>`;

  const valHtml = (v: string, maxWidth?: string) =>
    isBlank
      ? `<span class="field-value field-underline"${maxWidth ? ` style="max-width: ${maxWidth};"` : ""}>&nbsp;</span>`
      : `<span class="field-value">${escapeHtml(v || "-")}</span>`;

  const defaultAddress =
    "1st Floor, C Wing, MBC Tech Park,\nMBC Compound, Sainath Nagar,\nKasarvadavli, Ghodbunder Road, Thane West,\nMumbai - 400615, Maharashtra, India";
  const addressHtml = escapeHtml(employee.officeAddress || defaultAddress).replace(
    /\n/g,
    "<br />"
  );

  return `
    <!-- PAGE 1: FRONT -->
    <div class="card-page">
      <div class="front-header">
        <div class="header-brand">
          ${getWhiteLogoHtml()}
        </div>

        <div class="photo-frame">
          <div class="photo-box">
            ${photoBlock}
          </div>
        </div>
      </div>

      <div class="front-body">
        <div class="front-watermark">${INA_MARK_SVG("#E7F3FA")}</div>

        <div class="front-content">
          <div class="form-heading">
            <div class="form-title">FORM-X</div>
            <div class="form-sub">See Rule 57</div>
          </div>

          <div class="details-table">
          <div class="field-row">
            <span class="field-label">Name</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.name)}
          </div>

          <div class="field-row">
            <span class="field-label">Date of birth</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.dob)}
          </div>

          <div class="field-row">
            <span class="field-label">Gender</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.gender, "10mm")}
          </div>

          <div class="field-row">
            <span class="field-label">Date of joining</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.doj)}
          </div>

          <div class="field-row">
            <span class="field-label">Designation</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.designation)}
          </div>

          <div class="field-row">
            <span class="field-label">UID</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.uid)}
          </div>

          <div class="field-row">
            <span class="field-label">Emergency no.</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.emergency_contact)}
          </div>

          <div class="field-row">
            <span class="field-label">Employee ID</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.employee_id, "12mm")}
          </div>

          <div class="field-row">
            <span class="field-label">Blood group</span>
            <span class="field-colon">:</span>
            ${valHtml(employee.blood_group, "10mm")}
          </div>
          </div>
        </div>

        <div class="signatories">
          <div class="sig-block">
            <div class="sig-line"></div>
            <div class="sig-label">Employee<br />signature</div>
          </div>

          <div class="sig-block">
            ${getStampHtml()}
            <div class="sig-line"></div>
            <div class="sig-label">Authorised<br />signatory</div>
          </div>
        </div>
      </div>

      <div class="front-footer"></div>
    </div>

    <!-- PAGE 2: REVERSE -->
    <div class="card-page back-page">
      <div class="back-watermark">${INA_MARK_SVG("rgba(255,255,255,0.08)")}</div>

      <div class="back-inner">
        <div class="back-title-row">
          <div class="back-title-icon">${INA_MARK_SVG("#FFFFFF")}</div>
          <h2 class="back-heading">Instructions</h2>
        </div>

        <ol class="instructions-list">
          <li>This badge relates only to the identity of the person described</li>
          <li>For security and verification purposes, this badge must be brought while entering the premises and produced on demand by security staff or an authorised officer of the company.</li>
          <li>Loss or theft of badge has to be immediately reported to issuing authority in writing.</li>
          <li>The charge will be levied for the replacement for the badge.</li>
          <li>This badge is non-transferable and must be surrendered immediately.</li>
        </ol>

        <div class="back-divider"></div>

        <div class="company-name">Ina TechFM Global Solution Pvt. Ltd.</div>
        <div class="company-address">${addressHtml}</div>
        <div class="company-phone">Phone: +91 9326906715</div>
      </div>
    </div>`;
}

export function renderCombinedIdCardsHtml(
  employees: CardEmployeeData[],
  title = "Ina TechFM — Combined Printable ID Cards"
): string {
  const cardsMarkup = employees.map(renderCardPairMarkup).join("\n");
  return renderIdCardDocument(title, cardsMarkup, false);
}

export function renderIdCardHtml(
  employee: CardEmployeeData,
  options?: { forPreview?: boolean }
): string {
  const forPreview = options?.forPreview ?? false;
  return renderIdCardDocument(
    `${employee.employee_id} - ${employee.name}`,
    renderCardPairMarkup(employee),
    forPreview
  );
}

function renderIdCardDocument(
  title: string,
  cardsMarkup: string,
  forPreview: boolean
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    ${getPoppinsFontFaceCss()}

    @page {
      size: 55mm 85mm;
      margin: 0;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    html, body {
      margin: 0;
      padding: 0;
      font-family: "Poppins", "Segoe UI", "Calibri", Arial, Helvetica, sans-serif;
      color: #0f172a;
      background: ${forPreview ? "#e5e7eb" : "#ffffff"};
    }

    .cards-wrapper {
      ${
        forPreview
          ? `display: flex; flex-wrap: wrap; gap: 16px; justify-content: center; padding: 16px;`
          : ""
      }
    }

    .card-page {
      width: 55mm;
      height: 85mm;
      position: relative;
      overflow: hidden;
      background: #ffffff;
      ${
        forPreview
          ? `box-shadow: 0 8px 24px rgba(0,0,0,0.16);`
          : `page-break-after: always; break-after: page;`
      }
    }

    .card-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    /* ================= FRONT PAGE ================= */
    .front-header {
      height: 19.5mm;
      background: linear-gradient(145deg, #2193D4 0%, #1077B8 100%);
      position: relative;
      padding: 4.5mm 4.5mm 0 5mm;
      display: flex;
      justify-content: flex-start;
      align-items: flex-start;
    }

    .header-brand {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      margin-top: 0.5mm;
    }

    .header-logo {
      height: 9.2mm;
      width: auto;
      display: block;
    }

    .form-heading {
      margin-bottom: 2.8mm;
    }

    .form-title {
      font-size: 9pt;
      font-weight: 800;
      color: #162638;
      letter-spacing: 0.2px;
      line-height: 1.1;
    }

    .form-sub {
      font-size: 6.8pt;
      font-weight: 500;
      color: #1e293b;
      margin-top: 0.4mm;
    }

    .photo-frame {
      position: absolute;
      top: 4.2mm;
      right: 4.5mm;
      width: 19.5mm;
      height: 23.5mm;
      background: #ffffff;
      border-radius: 2mm;
      padding: 0.65mm;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
      z-index: 3;
    }

    .photo-box {
      width: 100%;
      height: 100%;
      border: 0.35mm solid #B8D4E6;
      border-radius: 1.4mm;
      background: #ffffff;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .photo-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      object-position: center center;
      image-rendering: auto;
      display: block;
      transition: transform 0.08s ease-out;
    }

    .photo-placeholder {
      font-size: 6.5pt;
      color: #94a3b8;
      font-weight: 600;
      letter-spacing: 0.5px;
    }

    .front-body {
      position: relative;
      height: calc(85mm - 19.5mm - 4mm);
      padding: 3.2mm 3.5mm 2.2mm 5mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .front-content {
      position: relative;
      z-index: 2;
    }

    .front-watermark {
      position: absolute;
      right: 0mm;
      bottom: 1.5mm;
      width: 38.5mm;
      height: 55.5mm;
      pointer-events: none;
      z-index: 0;
    }

    .details-table {
      position: relative;
      z-index: 2;
      display: flex;
      flex-direction: column;
      gap: 1.15mm;
    }

    .field-row {
      display: flex;
      align-items: baseline;
      font-size: 6.3pt;
      line-height: 1.22;
    }

    .field-label {
      width: 17.2mm;
      flex-shrink: 0;
      color: #334155;
      font-weight: 500;
      font-size: 6pt;
      white-space: nowrap;
    }

    .field-colon {
      width: 2mm;
      flex-shrink: 0;
      font-weight: 700;
      color: #0f172a;
    }

    .field-value {
      flex: 1;
      font-weight: 700;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 5.9pt;
    }

    .field-underline {
      border-bottom: 0.22mm solid #475569;
      height: 1.8mm;
      line-height: 1;
      display: inline-block;
      margin-right: 1.5mm;
    }

    .signatories {
      position: relative;
      z-index: 2;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding: 0 0.5mm;
      margin-top: 6mm;
    }

    .sig-block {
      width: 17.5mm;
      text-align: center;
      position: relative;
    }

    .auth-stamp {
      position: absolute;
      left: 50%;
      bottom: 4.8mm;
      transform: translateX(-50%);
      width: 11.8mm;
      height: auto;
      pointer-events: none;
      z-index: 4;
    }

    .sig-line {
      border-top: 0.25mm solid #475569;
      margin-bottom: 0.9mm;
    }

    .sig-label {
      font-size: 5.8pt;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.15;
    }

    .front-footer {
      height: 4mm;
      background: linear-gradient(90deg, #1E8ED1 0%, #1077B8 100%);
    }

    /* ================= REVERSE PAGE ================= */
    .back-page {
      background: linear-gradient(155deg, #2193D4 0%, #1077B8 100%);
      color: #ffffff;
      padding: 5mm 4.5mm 4mm 5mm;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
    }

    .back-watermark {
      position: absolute;
      right: 1mm;
      bottom: 2mm;
      width: 40mm;
      height: 56mm;
      pointer-events: none;
      z-index: 0;
    }

    .back-inner {
      position: relative;
      z-index: 2;
    }

    .back-title-row {
      display: flex;
      align-items: center;
      gap: 1.8mm;
      margin-bottom: 2.4mm;
    }

    .back-title-icon {
      width: 2.8mm;
      height: 3.9mm;
      flex-shrink: 0;
    }

    .back-heading {
      font-size: 8.8pt;
      font-weight: 700;
      margin: 0;
      color: #ffffff;
      letter-spacing: 0.2px;
    }

    .instructions-list {
      margin: 0;
      padding-left: 4mm;
      font-size: 5.95pt;
      line-height: 1.32;
      font-weight: 500;
      color: #ffffff;
    }

    .instructions-list li {
      margin-bottom: 1.15mm;
      padding-left: 0.8mm;
    }

    .back-divider {
      width: 7.5mm;
      height: 0.65mm;
      background: #ffffff;
      margin: 2.3mm 0 2mm 0;
    }

    .company-name {
      font-size: 6.4pt;
      font-weight: 700;
      color: #ffffff;
      margin-bottom: 0.6mm;
    }

    .company-address {
      font-size: 5.85pt;
      line-height: 1.3;
      font-weight: 400;
      color: #ffffff;
      opacity: 0.96;
    }

    .company-phone {
      font-size: 6.4pt;
      font-weight: 700;
      color: #ffffff;
      margin-top: 1.8mm;
    }
  </style>
</head>
<body>
  <div class="cards-wrapper">
    ${cardsMarkup}
  </div>
</body>
</html>`;
}
