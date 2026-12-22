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

const MAX_CACHE_ENTRIES = 80;
const CACHE_TTL_MS = 2 * 60 * 1000;
interface CacheEntry {
  buf: Buffer;
  ts: number;
}
declare global {
  var __inaPhotoCache: Map<string, CacheEntry> | undefined;
}

function getPhotoCache(): Map<string, CacheEntry> {
  if (!globalThis.__inaPhotoCache) {
    globalThis.__inaPhotoCache = new Map<string, CacheEntry>();
  }
  return globalThis.__inaPhotoCache;
}

function cacheSet(key: string, buf: Buffer) {
  if (!key.includes("/photos/")) return;
  const cache = getPhotoCache();
  if (cache.has(key)) cache.delete(key);
  cache.set(key, { buf, ts: Date.now() });
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}

export async function savePrivateFile(
  storageKey: string,
  data: Buffer | Uint8Array,
  options?: { skipDeleteCheck?: boolean }
): Promise<string> {
  const key = normalizeKey(storageKey);
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);

  if (isMongoConfigured()) {
    const bucket = await getGridFsBucket();
    if (!options?.skipDeleteCheck) {
      const db = await getMongoDb();
      const existing = await db
        .collection("ina_files.files")
        .find({ filename: key })
        .toArray();
      for (const file of existing) {
        await bucket.delete(file._id);
      }
    }

    await new Promise<void>((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(key);
      Readable.from(buf)
        .pipe(uploadStream)
        .on("finish", () => resolve())
        .on("error", reject);
    });
    cacheSet(key, buf);
    return key;
  }

  const fullPath = resolveSafePath(key);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buf);
  cacheSet(key, buf);
  return key;
}

export async function readPrivateFile(storageKey: string): Promise<Buffer> {
  const key = normalizeKey(storageKey);
  const cache = getPhotoCache();
  if (cache.has(key)) {
    const hit = cache.get(key)!;
    if (Date.now() - hit.ts < CACHE_TTL_MS) {
      cache.delete(key);
      cache.set(key, hit);
      return hit.buf;
    }
    cache.delete(key);
  }

  if (isMongoConfigured()) {
    const bucket = await getGridFsBucket();
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const stream = bucket.openDownloadStreamByName(key);
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => resolve());
      stream.on("error", reject);
    });
    const out = Buffer.concat(chunks);
    cacheSet(key, out);
    return out;
  }

  const fullPath = resolveSafePath(key);
  const out = await fs.readFile(fullPath);
  cacheSet(key, out);
  return out;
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
