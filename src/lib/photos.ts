import path from "node:path";
import JSZip from "jszip";

const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const MAX_SINGLE_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB per photo

export interface ExtractedPhoto {
  filename: string;
  basenameLower: string;
  stemLower: string;
  ext: string;
  mimeType: string;
  buffer: Buffer;
}

function detectImageMime(buf: Buffer, ext: string): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // Fallback if extension matches
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return null;
}

export async function extractPhotosFromZip(
  zipBuffer: Buffer
): Promise<Map<string, ExtractedPhoto>> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const byFilename = new Map<string, ExtractedPhoto>();

  for (const [entryPath, zipEntry] of Object.entries(zip.files)) {
    if (zipEntry.dir) continue;
    // Skip macOS metadata files
    if (entryPath.includes("__MACOSX/") || path.basename(entryPath).startsWith("._")) {
      continue;
    }

    const basename = path.basename(entryPath);
    const ext = path.extname(basename).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) continue;

    const buffer = await zipEntry.async("nodebuffer");
    if (buffer.length === 0 || buffer.length > MAX_SINGLE_IMAGE_BYTES) {
      continue;
    }

    const mimeType = detectImageMime(buffer, ext);
    if (!mimeType) continue;

    const basenameLower = basename.toLowerCase();
    const stemLower = path.basename(basename, ext).toLowerCase();

    byFilename.set(basenameLower, {
      filename: basename,
      basenameLower,
      stemLower,
      ext,
      mimeType,
      buffer,
    });
  }

  return byFilename;
}

export function matchPhotoForEmployee(
  photos: Map<string, ExtractedPhoto>,
  photoFilename: string,
  employeeId: string
): ExtractedPhoto | null {
  if (photoFilename) {
    const cleanName = path.basename(photoFilename).toLowerCase();
    const exact = photos.get(cleanName);
    if (exact) return exact;
  }

  if (employeeId) {
    const idLower = employeeId.trim().toLowerCase();
    for (const photo of photos.values()) {
      if (photo.stemLower === idLower) {
        return photo;
      }
    }
  }

  return null;
}
