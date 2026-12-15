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
  officeAddress?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let cachedLogoDataUrl: string | null = null;

function getInaLogoHtml(): string {
  if (!cachedLogoDataUrl) {
    const logoPath = path.join(process.cwd(), "src", "assets", "ina-logo.png");
    const buf = fs.readFileSync(logoPath);
    cachedLogoDataUrl = `data:image/png;base64,${buf.toString("base64")}`;
  }
  return `<img src="${cachedLogoDataUrl}" alt="Ina TechFM" style="height: 12mm; width: auto; display: block;" />`;
}

const BOTTOM_RIBBON_SVG = `
<svg viewBox="0 0 220 14" width="55mm" height="3.5mm" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
  <polygon points="0,7.5 52,7.5 56,11.5 0,11.5" fill="#0089C7" />
  <polygon points="57,4.5 92,4.5 99,9.5 220,9.5 220,12.5 63,12.5" fill="#0089C7" />
</svg>
`;

export function renderIdCardHtml(
  employee: CardEmployeeData,
  options?: { forPreview?: boolean }
): string {
  const forPreview = options?.forPreview ?? false;

  const zoom = employee.photoZoom ?? 1.05;
  const offsetX = employee.photoOffsetX ?? 0;
  const offsetY = employee.photoOffsetY ?? 0;

  const photoBlock = employee.photoDataUrl
    ? `<img src="${employee.photoDataUrl}" alt="${escapeHtml(employee.name)}" class="photo-img" style="transform: translate(${offsetX}%, ${offsetY}%) scale(${zoom}); transform-origin: center center;" />`
    : `<div class="photo-placeholder">PHOTO</div>`;

  const defaultAddress =
    "1st Floor, C Wing, MBC Tech Park,\nMBC Compound, Sainath Nagar,\nKasarvadavli, Ghodbunder Road, Thane West,\nMumbai - 400615, Maharashtra, India";
  const addressHtml = escapeHtml(employee.officeAddress || defaultAddress).replace(
    /\n/g,
    "<br />"
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(employee.employee_id)} - ${escapeHtml(employee.name)}</title>
  <style>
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
      font-family: "Calibri", "Segoe UI", Arial, Helvetica, sans-serif;
      color: #111827;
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

    /* FRONT PAGE */
    .front-inner {
      width: 100%;
      height: 100%;
      padding: 2mm 3mm 4.2mm 3.5mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .logo-wrap {
      display: flex;
      justify-content: center;
      align-items: center;
      margin-top: 0.2mm;
    }

    .top-section {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 1.2mm;
      gap: 2mm;
    }

    .form-box {
      flex: 1;
      text-align: center;
      padding-left: 2mm;
    }

    .form-title {
      font-family: "Cambria", Georgia, "Times New Roman", serif;
      font-size: 11.5pt;
      font-weight: 700;
      letter-spacing: 0.2px;
      color: #1a1a1a;
      line-height: 1.1;
    }

    .form-sub {
      font-family: "Cambria", Georgia, "Times New Roman", serif;
      font-size: 7.5pt;
      color: #1a1a1a;
      margin-top: 0.8mm;
    }

    .photo-box {
      width: 19.5mm;
      height: 23.5mm;
      border: 0.35mm solid #111111;
      background: #ffffff;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .photo-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 25%;
      image-rendering: auto;
      display: block;
      transition: transform 0.08s ease-out;
    }

    .photo-placeholder {
      font-size: 6.5pt;
      color: #9ca3af;
      font-weight: 600;
      letter-spacing: 0.5px;
    }

    .details-table {
      width: 100%;
      margin-top: 2.2mm;
      display: flex;
      flex-direction: column;
      gap: 1.15mm;
    }

    .field-row {
      display: flex;
      align-items: flex-end;
      font-size: 6.5pt;
      line-height: 1.2;
      min-height: 3.1mm;
      padding-left: 2.5mm;
      padding-right: 1.5mm;
    }

    .field-row.dob-row {
      padding-right: 0mm;
    }

    .field-label {
      width: 13mm;
      flex-shrink: 0;
      font-weight: 400;
      color: #111111;
    }

    .field-colon {
      width: 2mm;
      flex-shrink: 0;
      text-align: center;
      font-weight: 600;
    }

    .field-value {
      flex: 1;
      border-bottom: 0.25mm solid #111111;
      padding: 0 0.6mm 0.2mm 0.6mm;
      font-weight: 600;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 6pt;
    }

    .field-value.name-val {
      font-size: 5.9pt;
    }

    .dob-gender-wrap {
      flex: 1;
      display: flex;
      align-items: flex-end;
      gap: 1.2mm;
      min-width: 0;
    }

    .dob-val {
      flex: 1;
      border-bottom: 0.25mm solid #111111;
      padding: 0 0.6mm 0.2mm 0.6mm;
      font-weight: 600;
      font-size: 6.3pt;
      white-space: nowrap;
    }

    .gender-label {
      font-weight: 700;
      font-size: 6.4pt;
      flex-shrink: 0;
    }

    .gender-val {
      width: 7.5mm;
      flex-shrink: 0;
      border-bottom: 0.25mm solid #111111;
      padding: 0 0.4mm 0.2mm 0.4mm;
      font-weight: 600;
      font-size: 6.1pt;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
    }

    .signatories {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: 2mm;
      padding: 0 0.5mm 0.4mm 0.5mm;
      font-size: 6.8pt;
      font-weight: 700;
      color: #111111;
    }

    .auth-sig {
      margin-bottom: 1mm;
    }

    .ribbon-footer {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      line-height: 0;
    }

    /* REVERSE PAGE */
    .back-page {
      background: #0C8AC7;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .back-content {
      flex: 1;
      padding: 3.5mm 3mm 2mm 3mm;
      color: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 0;
    }

    .back-heading {
      text-align: center;
      font-size: 7.5pt;
      font-weight: 700;
      letter-spacing: 0.3px;
      margin: 0 0 2mm 0;
      text-transform: uppercase;
    }

    .instructions-list {
      margin: 0;
      padding-left: 5.2mm;
      padding-right: 1mm;
      font-size: 6.45pt;
      line-height: 1.28;
      font-weight: 600;
    }

    .instructions-list li {
      margin-bottom: 1mm;
    }

    .company-address {
      text-align: center;
      font-size: 6.35pt;
      line-height: 1.3;
      font-weight: 600;
      margin-top: 1mm;
    }

    .back-white-band {
      height: 5.5mm;
      background: #ffffff;
      position: relative;
      flex-shrink: 0;
    }
  </style>
</head>
<body>
  <div class="cards-wrapper">
    <!-- PAGE 1: FRONT -->
    <div class="card-page">
      <div class="front-inner">
        <div>
          <div class="logo-wrap">${getInaLogoHtml()}</div>

          <div class="top-section">
            <div class="form-box">
              <div class="form-title">FORM-X</div>
              <div class="form-sub">See Rule 57</div>
            </div>
            <div class="photo-box">
              ${photoBlock}
            </div>
          </div>

          <div class="details-table">
            <div class="field-row">
              <span class="field-label">Name</span>
              <span class="field-colon">:</span>
              <span class="field-value name-val">${escapeHtml(employee.name)}</span>
            </div>

            <div class="field-row dob-row">
              <span class="field-label">DOB</span>
              <span class="field-colon">:</span>
              <div class="dob-gender-wrap">
                <span class="dob-val">${escapeHtml(employee.dob)}</span>
                <span class="gender-label">GENDER :</span>
                <span class="gender-val">${escapeHtml(employee.gender)}</span>
              </div>
            </div>

            <div class="field-row">
              <span class="field-label">DOJ</span>
              <span class="field-colon">:</span>
              <span class="field-value">${escapeHtml(employee.doj)}</span>
            </div>

            <div class="field-row">
              <span class="field-label">DESIG</span>
              <span class="field-colon">:</span>
              <span class="field-value">${escapeHtml(employee.designation)}</span>
            </div>

            <div class="field-row">
              <span class="field-label">UID</span>
              <span class="field-colon">:</span>
              <span class="field-value">${escapeHtml(employee.uid)}</span>
            </div>

            <div class="field-row">
              <span class="field-label">Emer. Cont.</span>
              <span class="field-colon">:</span>
              <span class="field-value">${escapeHtml(employee.emergency_contact)}</span>
            </div>

            <div class="field-row">
              <span class="field-label">EMP. ID.</span>
              <span class="field-colon">:</span>
              <span class="field-value">${escapeHtml(employee.employee_id)}</span>
            </div>

            <div class="field-row">
              <span class="field-label">BLD. GRP.</span>
              <span class="field-colon">:</span>
              <span class="field-value">${escapeHtml(employee.blood_group)}</span>
            </div>
          </div>
        </div>

        <div class="signatories">
          <span>Emp. Signatory</span>
          <span class="auth-sig">Auth. Signatory</span>
        </div>
      </div>

      <div class="ribbon-footer">${BOTTOM_RIBBON_SVG}</div>
    </div>

    <!-- PAGE 2: REVERSE -->
    <div class="card-page back-page">
      <div class="back-content">
        <div>
          <h2 class="back-heading">INSTRUCTIONS</h2>
          <ol class="instructions-list">
            <li>This badge relates only to the identity of the person described.</li>
            <li>For security and verification purposes, the badge must be brought while entering the premises and produced on demand by security staff or an authorised officer of the company.</li>
            <li>Loss or theft of the badge has to be immediately reported to the issuing authority in writing.</li>
            <li>The charge will be levied for replacement of the badge.</li>
            <li>This badge is non-transferable and must be surrendered immediately.</li>
          </ol>
        </div>

        <div class="company-address">
          Ina TechFM Global Solution Pvt. Ltd.<br />
          ${addressHtml}
        </div>
      </div>

      <div class="back-white-band">
        <div class="ribbon-footer">${BOTTOM_RIBBON_SVG}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}
