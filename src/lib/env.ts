import path from "node:path";

const isVercel = process.env.VERCEL === "1";

export const env = {
  get AUTH_SECRET() {
    return (
      process.env.AUTH_SECRET || "ina-techfm-dev-secret-change-in-production-2026"
    );
  },
  get DEFAULT_ADMIN_EMAIL() {
    return process.env.DEFAULT_ADMIN_EMAIL || "admin@inatechfm.com";
  },
  get DEFAULT_ADMIN_PASSWORD() {
    return process.env.DEFAULT_ADMIN_PASSWORD || "Admin@123";
  },
  get DATA_DIR() {
    return path.resolve(
      process.cwd(),
      process.env.DATA_DIR || (isVercel ? "/tmp/ina-data" : "./data")
    );
  },
  get STORAGE_DIR() {
    return path.resolve(
      process.cwd(),
      process.env.STORAGE_DIR || (isVercel ? "/tmp/ina-storage" : "./storage")
    );
  },
  get CHROME_EXECUTABLE_PATH() {
    return process.env.CHROME_EXECUTABLE_PATH || "";
  },
  get GEMINI_API_KEY() {
    return process.env.GEMINI_API_KEY || "";
  },
  get GEMINI_IMAGE_MODEL() {
    return process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
  },
  get MONGODB_URI() {
    return process.env.MONGODB_URI || "";
  },
  get MONGODB_DB_NAME() {
    return process.env.MONGODB_DB_NAME || "ina_id_cards";
  },
};

export function isMongoConfigured(): boolean {
  return Boolean(
    env.MONGODB_URI && !env.MONGODB_URI.includes("<db_password>")
  );
}
