import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ina TechFM — Bulk ID Card Generation System",
  description:
    "Admin portal for bulk employee ID card validation, preview, and print-ready PDF generation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans">
        {children}
      </body>
    </html>
  );
}
