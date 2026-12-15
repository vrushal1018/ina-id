import path from "node:path";

export const env = {
  AUTH_SECRET:
    process.env.AUTH_SECRET || "ina-techfm-dev-secret-change-in-production-2026",
  DEFAULT_ADMIN_EMAIL:
    process.env.DEFAULT_ADMIN_EMAIL || "admin@inatechfm.com",
  DEFAULT_ADMIN_PASSWORD: process.env.DEFAULT_ADMIN_PASSWORD || "Admin@123",
  DATA_DIR: path.resolve(process.cwd(), process.env.DATA_DIR || "./data"),
  STORAGE_DIR: path.resolve(
    process.cwd(),
    process.env.STORAGE_DIR || "./storage"
  ),
  CHROME_EXECUTABLE_PATH: process.env.CHROME_EXECUTABLE_PATH || "",
};
