import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { env, isMongoConfigured } from "@/lib/env";
import { getGridFsBucket, getMongoDb } from "@/lib/mongo";

function resolveSafePath(storageKey: string): string {
  const normalized = storageKey.replace(/\\/g, "/").replace(/^\/+/, "");
  const fullPath = path.resolve(env.STORAGE_DIR, normalized);
  const rootDir = path.resolve(env.STORAGE_DIR);
  if (!fullPath.startsWith(rootDir + path.sep) && fullPath !== rootDir) {
    throw new Error("Invalid storage key path");
  }
  return fullPath;
}

function normalizeKey(storageKey: string): string {
  return storageKey.replace(/\\/g, "/").replace(/^\/+/, "");
}

export async function savePrivateFile(
  storageKey: string,
  data: Buffer | Uint8Array
): Promise<string> {
  const key = normalizeKey(storageKey);

  if (isMongoConfigured()) {
    const bucket = await getGridFsBucket();
    const db = await getMongoDb();
    const existing = await db
      .collection("ina_files.files")
      .find({ filename: key })
      .toArray();
    for (const file of existing) {
      await bucket.delete(file._id);
    }

    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    await new Promise<void>((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(key);
      Readable.from(buf)
        .pipe(uploadStream)
        .on("finish", () => resolve())
        .on("error", reject);
    });
    return key;
  }

  const fullPath = resolveSafePath(key);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, data);
  return key;
}

export async function readPrivateFile(storageKey: string): Promise<Buffer> {
  const key = normalizeKey(storageKey);

  if (isMongoConfigured()) {
    const bucket = await getGridFsBucket();
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const stream = bucket.openDownloadStreamByName(key);
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => resolve());
      stream.on("error", reject);
    });
    return Buffer.concat(chunks);
  }

  const fullPath = resolveSafePath(key);
  return fs.readFile(fullPath);
}

export async function fileExists(storageKey: string): Promise<boolean> {
  const key = normalizeKey(storageKey);

  if (isMongoConfigured()) {
    try {
      const db = await getMongoDb();
      const doc = await db
        .collection("ina_files.files")
        .findOne({ filename: key }, { projection: { _id: 1 } });
      return Boolean(doc);
    } catch {
      return false;
    }
  }

  try {
    const fullPath = resolveSafePath(key);
    await fs.access(fullPath);
    return true;
  } catch {
    return false;
  }
}

export async function deletePrivateFile(storageKey: string): Promise<void> {
  const key = normalizeKey(storageKey);

  if (isMongoConfigured()) {
    try {
      const bucket = await getGridFsBucket();
      const db = await getMongoDb();
      const files = await db
        .collection("ina_files.files")
        .find({ filename: key })
        .toArray();
      for (const f of files) {
        await bucket.delete(f._id);
      }
    } catch {
      // Ignore
    }
    return;
  }

  try {
    const fullPath = resolveSafePath(key);
    await fs.unlink(fullPath);
  } catch {
    // Ignore if already deleted
  }
}

export async function deleteBatchStorage(batchId: string): Promise<void> {
  const safeId = batchId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return;

  if (isMongoConfigured()) {
    try {
      const bucket = await getGridFsBucket();
      const db = await getMongoDb();
      const files = await db
        .collection("ina_files.files")
        .find({ filename: { $regex: `^batches/${safeId}/` } })
        .toArray();
      for (const f of files) {
        await bucket.delete(f._id);
      }
    } catch {
      // Ignore
    }
    return;
  }

  const batchDir = resolveSafePath(`batches/${safeId}`);
  await fs.rm(batchDir, { recursive: true, force: true });
}
