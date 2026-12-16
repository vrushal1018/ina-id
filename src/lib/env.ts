import path from "node:path";

const isVercel = process.env.VERCEL === "1";

export const env = {
  AUTH_SECRET:
    process.env.AUTH_SECRET || "ina-techfm-dev-secret-change-in-production-2026",
  DEFAULT_ADMIN_EMAIL:
    process.env.DEFAULT_ADMIN_EMAIL || "admin@inatechfm.com",
  DEFAULT_ADMIN_PASSWORD: process.env.DEFAULT_ADMIN_PASSWORD || "Admin@123",
  DATA_DIR: path.resolve(
    process.cwd(),
    process.env.DATA_DIR || (isVercel ? "/tmp/ina-data" : "./data")
  ),
  STORAGE_DIR: path.resolve(
    process.cwd(),
    process.env.STORAGE_DIR || (isVercel ? "/tmp/ina-storage" : "./storage")
  ),
  CHROME_EXECUTABLE_PATH: process.env.CHROME_EXECUTABLE_PATH || "",
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || "",
  GEMINI_IMAGE_MODEL: process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image",
  MONGODB_URI: process.env.MONGODB_URI || "",
  MONGODB_DB_NAME: process.env.MONGODB_DB_NAME || "ina_id_cards",
};

export function isMongoConfigured(): boolean {
  return Boolean(
    env.MONGODB_URI && !env.MONGODB_URI.includes("<db_password>")
  );
}
