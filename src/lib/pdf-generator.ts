import fs from "node:fs";
import { chromium, type Browser } from "playwright-core";
import { env } from "@/lib/env";
import {
  renderCombinedIdCardsHtml,
  renderIdCardHtml,
  type CardEmployeeData,
} from "@/lib/card-template";

function findLocalBrowserExecutable(): string | undefined {
  if (env.CHROME_EXECUTABLE_PATH && fs.existsSync(env.CHROME_EXECUTABLE_PATH)) {
    return env.CHROME_EXECUTABLE_PATH;
  }

  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export async function launchPdfBrowser(): Promise<Browser> {
  const localExecutable = findLocalBrowserExecutable();
  if (localExecutable) {
    return chromium.launch({
      executablePath: localExecutable,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
      ],
    });
  }

  // Serverless fallback (e.g. Vercel) using @sparticuz/chromium
  const sparticuz = (await import("@sparticuz/chromium")).default;
  const executablePath = await sparticuz.executablePath();
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      ...sparticuz.args,
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ],
  });
}

export async function withPdfBrowser<T>(
  fn: (browser: Browser) => Promise<T>
): Promise<T> {
  const browser = await launchPdfBrowser();
  try {
    return await fn(browser);
  } finally {
    await browser.close();
  }
}

export async function generateEmployeeCardPdf(
  employee: CardEmployeeData,
  existingBrowser?: Browser
): Promise<Buffer> {
  const runWithBrowser = async (browser: Browser): Promise<Buffer> => {
    const context = await browser.newContext({
      viewport: { width: 416, height: 643 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    try {
      const html = renderIdCardHtml(employee, { forPreview: false });
      await page.setContent(html, { waitUntil: "load" });
      const pdfBytes = await page.pdf({
        width: "55mm",
        height: "85mm",
        printBackground: true,
        margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
        preferCSSPageSize: true,
      });
      return Buffer.from(pdfBytes);
    } finally {
      await context.close();
    }
  };

  if (existingBrowser) {
    return runWithBrowser(existingBrowser);
  }

  return withPdfBrowser(runWithBrowser);
}

export async function generateCombinedCardsPdf(
  employees: CardEmployeeData[],
  title?: string
): Promise<Buffer> {
  return withPdfBrowser(async (browser) => {
    const context = await browser.newContext({
      viewport: { width: 416, height: 643 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    try {
      const html = renderCombinedIdCardsHtml(employees, title);
      await page.setContent(html, { waitUntil: "load" });
      const pdfBytes = await page.pdf({
        width: "55mm",
        height: "85mm",
        printBackground: true,
        margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
        preferCSSPageSize: true,
      });
      return Buffer.from(pdfBytes);
    } finally {
      await context.close();
    }
  });
}
