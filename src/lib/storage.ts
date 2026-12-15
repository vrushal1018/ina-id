import fs from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";

function resolveSafePath(storageKey: string): string {
  const normalized = storageKey.replace(/\\/g, "/").replace(/^\/+/, "");
  const fullPath = path.resolve(env.STORAGE_DIR, normalized);
  const rootDir = path.resolve(env.STORAGE_DIR);
  if (!fullPath.startsWith(rootDir + path.sep) && fullPath !== rootDir) {
    throw new Error("Invalid storage key path");
  }
  return fullPath;
}

export async function savePrivateFile(
  storageKey: string,
  data: Buffer | Uint8Array
): Promise<string> {
  const fullPath = resolveSafePath(storageKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, data);
  return storageKey;
}

export async function readPrivateFile(storageKey: string): Promise<Buffer> {
  const fullPath = resolveSafePath(storageKey);
  return fs.readFile(fullPath);
}

export async function fileExists(storageKey: string): Promise<boolean> {
  try {
    const fullPath = resolveSafePath(storageKey);
    await fs.access(fullPath);
    return true;
  } catch {
    return false;
  }
}

export async function deletePrivateFile(storageKey: string): Promise<void> {
  try {
    const fullPath = resolveSafePath(storageKey);
    await fs.unlink(fullPath);
  } catch {
    // Ignore if already deleted
  }
}

export async function deleteBatchStorage(batchId: string): Promise<void> {
  const safeId = batchId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return;
  const batchDir = resolveSafePath(`batches/${safeId}`);
  await fs.rm(batchDir, { recursive: true, force: true });
}
