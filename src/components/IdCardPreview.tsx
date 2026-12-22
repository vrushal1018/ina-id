"use client";

import { getOfficeById } from "@/lib/offices";

export interface PreviewEmployeeData {
  id: string;
  employee_id: string;
  name: string;
  dob: string;
  gender: string;
  doj: string;
  designation: string;
  uid: string;
  emergency_contact: string;
  blood_group: string;
  photo_storage_key: string | null;
  office_id?: string;
  updated_at?: string;
}

const InaMarkSvg = ({ fill }: { fill: string }) => (
  <svg
    viewBox="0 0 64 96"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className="w-full h-full block"
  >
    <circle cx="43" cy="14.5" r="11.5" fill={fill} />
    <path
      d="M2 28.5 L34 28.5 L56 47.5 L56 94 L35 94 L35 55.5 L2 28.5 Z"
      fill={fill}
    />
  </svg>
);

export default function IdCardPreview({
  employee,
  photoZoom,
  photoOffsetX,
  photoOffsetY,
  photoRotation,
}: {
  employee: PreviewEmployeeData;
  photoZoom: number;
  photoOffsetX: number;
  photoOffsetY: number;
  photoRotation: number;
}) {
  const office = getOfficeById(employee.office_id);
  const addressLines = (office.address || "").split("\n");
  const photoUrl = employee.photo_storage_key
    ? `/api/employees/${employee.id}/photo${employee.updated_at ? `?v=${encodeURIComponent(employee.updated_at)}` : ""}`
    : null;

  return (
    <div
      className="flex flex-wrap gap-4 justify-center items-start p-4 select-none"
      style={{ fontFamily: `"Poppins", "Segoe UI", Arial, sans-serif` }}
    >
      {/* PAGE 1: FRONT */}
      <div
        className="relative overflow-hidden bg-white shrink-0"
        style={{
          width: "55mm",
          height: "85mm",
          boxShadow: "0 8px 24px rgba(0,0,0,0.16)",
        }}
      >
        {/* Header */}
        <div
          className="relative flex justify-start items-start"
          style={{
            height: "19.5mm",
            background: "linear-gradient(145deg, #2193D4 0%, #1077B8 100%)",
            padding: "4.5mm 4.5mm 0 5mm",
          }}
        >
          <div className="flex flex-col items-start" style={{ marginTop: "0.5mm" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/ina-logo-white.png"
              alt="Ina TechFM"
              style={{ height: "9.2mm", width: "auto", display: "block" }}
            />
          </div>

          <div
            className="absolute bg-white"
            style={{
              top: "4.2mm",
              right: "4.5mm",
              width: "19.5mm",
              height: "23.5mm",
              borderRadius: "2mm",
              padding: "0.65mm",
              boxShadow: "0 1px 4px rgba(0,0,0,0.12)",
              zIndex: 3,
            }}
          >
            <div
              className="w-full h-full bg-white overflow-hidden flex items-center justify-center"
              style={{
                border: "0.35mm solid #B8D4E6",
                borderRadius: "1.4mm",
              }}
            >
              {photoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  key={photoUrl}
                  src={photoUrl}
                  alt={employee.name}
                  decoding="async"
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    objectPosition: "center center",
                    display: "block",
                    transform: `translate(${photoOffsetX}%, ${photoOffsetY}%) rotate(${photoRotation}deg) scale(${photoZoom})`,
                    transformOrigin: "center center",
                    transition: "transform 0.06s ease-out",
                  }}
                />
              ) : (
                <span
                  style={{
                    fontSize: "6.5pt",
                    color: "#94a3b8",
                    fontWeight: 600,
                    letterSpacing: "0.5px",
                  }}
                >
                  PHOTO
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Front Body */}
        <div
          className="relative flex flex-col justify-between"
          style={{
            height: "calc(85mm - 19.5mm - 4mm)",
            padding: "3.2mm 3.5mm 2.2mm 5mm",
          }}
        >
          <div
            className="absolute pointer-events-none"
            style={{
              right: "0mm",
              bottom: "1.5mm",
              width: "38.5mm",
              height: "55.5mm",
              zIndex: 0,
            }}
          >
            <InaMarkSvg fill="#E7F3FA" />
          </div>

          <div className="relative" style={{ zIndex: 2 }}>
            <div style={{ marginBottom: "2.8mm" }}>
              <div
                style={{
                  fontSize: "9pt",
                  fontWeight: 800,
                  color: "#162638",
                  letterSpacing: "0.2px",
                  lineHeight: 1.1,
                }}
              >
                FORM-X
              </div>
              <div
                style={{
                  fontSize: "6.8pt",
                  fontWeight: 500,
                  color: "#1e293b",
                  marginTop: "0.4mm",
                }}
              >
                See Rule 57
              </div>
            </div>

            <div className="flex flex-col" style={{ gap: "1.15mm" }}>
              {[
                ["Name", employee.name],
                ["Date of birth", employee.dob],
                ["Gender", employee.gender],
                ["Date of joining", employee.doj],
                ["Designation", employee.designation],
                ["UID", employee.uid],
                ["Emergency no.", employee.emergency_contact],
                ["Employee ID", employee.employee_id],
                ["Blood group", employee.blood_group],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="flex items-baseline"
                  style={{ fontSize: "6.3pt", lineHeight: 1.22 }}
                >
                  <span
                    className="shrink-0 whitespace-nowrap"
                    style={{
                      width: "17.2mm",
                      color: "#334155",
                      fontWeight: 500,
                      fontSize: "6pt",
                    }}
                  >
                    {label}
                  </span>
                  <span
                    className="shrink-0"
                    style={{ width: "2mm", fontWeight: 700, color: "#0f172a" }}
                  >
                    :
                  </span>
                  <span
                    className="flex-1 truncate"
                    style={{
                      fontWeight: 700,
                      color: "#0f172a",
                      fontSize: "5.9pt",
                    }}
                  >
                    {val || "-"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div
            className="relative flex justify-between items-end"
            style={{ zIndex: 2, padding: "0 0.5mm", marginTop: "6mm" }}
          >
            <div className="text-center relative" style={{ width: "17.5mm" }}>
              <div
                style={{
                  borderTop: "0.25mm solid #475569",
                  marginBottom: "0.9mm",
                }}
              />
              <div
                style={{
                  fontSize: "5.8pt",
                  fontWeight: 700,
                  color: "#0f172a",
                  lineHeight: 1.15,
                }}
              >
                Employee
                <br />
                signature
              </div>
            </div>

            <div className="text-center relative" style={{ width: "17.5mm" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/ina-stamp.png"
                alt="Authorised Stamp"
                className="absolute pointer-events-none"
                style={{
                  left: "50%",
                  bottom: "5.5mm",
                  transform: "translateX(-50%)",
                  width: "13.5mm",
                  height: "auto",
                  zIndex: 4,
                }}
              />
              <div
                style={{
                  borderTop: "0.25mm solid #475569",
                  marginBottom: "0.9mm",
                }}
              />
              <div
                style={{
                  fontSize: "5.8pt",
                  fontWeight: 700,
                  color: "#0f172a",
                  lineHeight: 1.15,
                }}
              >
                Authorised
                <br />
                signatory
              </div>
            </div>
          </div>
        </div>

        {/* Front Footer */}
        <div
          style={{
            height: "4mm",
            background: "linear-gradient(90deg, #1E8ED1 0%, #1077B8 100%)",
          }}
        />
      </div>

      {/* PAGE 2: REVERSE */}
      <div
        className="relative overflow-hidden text-white flex flex-col justify-start shrink-0"
        style={{
          width: "55mm",
          height: "85mm",
          background: "linear-gradient(155deg, #2193D4 0%, #1077B8 100%)",
          padding: "5mm 4.5mm 4mm 5mm",
          boxShadow: "0 8px 24px rgba(0,0,0,0.16)",
        }}
      >
        <div
          className="absolute pointer-events-none"
          style={{
            right: "1mm",
            bottom: "2mm",
            width: "40mm",
            height: "56mm",
            zIndex: 0,
          }}
        >
          <InaMarkSvg fill="rgba(255,255,255,0.08)" />
        </div>

        <div className="relative" style={{ zIndex: 2 }}>
          <div
            className="flex items-center"
            style={{ gap: "1.8mm", marginBottom: "2.4mm" }}
          >
            <div style={{ width: "2.8mm", height: "3.9mm", flexShrink: 0 }}>
              <InaMarkSvg fill="#ffffff" />
            </div>
            <h4
              style={{
                fontSize: "8.8pt",
                fontWeight: 700,
                margin: 0,
                color: "#ffffff",
                letterSpacing: "0.2px",
              }}
            >
              Instructions
            </h4>
          </div>

          <ol
            className="list-decimal"
            style={{
              margin: 0,
              paddingLeft: "4mm",
              fontSize: "5.95pt",
              lineHeight: 1.32,
              fontWeight: 500,
              color: "#ffffff",
            }}
          >
            <li style={{ marginBottom: "1.15mm", paddingLeft: "0.8mm" }}>
              This badge relates only to the identity of the person described
            </li>
            <li style={{ marginBottom: "1.15mm", paddingLeft: "0.8mm" }}>
              For security and verification purposes, this badge must be brought
              while entering the premises and produced on demand by security
              staff or any authorised officer of the company.
            </li>
            <li style={{ marginBottom: "1.15mm", paddingLeft: "0.8mm" }}>
              Loss or theft of badge has to be immediately reported to issuing
              authority in writing.
            </li>
            <li style={{ marginBottom: "1.15mm", paddingLeft: "0.8mm" }}>
              The charge will be levied for the replacement of the badge.
            </li>
            <li style={{ marginBottom: "1.15mm", paddingLeft: "0.8mm" }}>
              This badge is non-transferable and must be surrendered immediately.
            </li>
          </ol>

          <div
            style={{
              width: "7.5mm",
              height: "0.65mm",
              background: "#ffffff",
              margin: "2.3mm 0 2mm 0",
            }}
          />

          <div
            style={{
              fontSize: "6.4pt",
              fontWeight: 700,
              color: "#ffffff",
              marginBottom: "0.6mm",
            }}
          >
            Ina TechFM Global Solution Pvt. Ltd.
          </div>
          <div
            style={{
              fontSize: "5.85pt",
              lineHeight: 1.3,
              fontWeight: 400,
              color: "#ffffff",
              opacity: 0.96,
            }}
          >
            {addressLines.map((line, idx) => (
              <span key={idx}>
                {line}
                {idx < addressLines.length - 1 && <br />}
              </span>
            ))}
          </div>
          <div
            style={{
              fontSize: "6.4pt",
              fontWeight: 700,
              color: "#ffffff",
              marginTop: "1.8mm",
            }}
          >
            Phone: +91 9326906715
          </div>
        </div>
      </div>
    </div>
  );
}

