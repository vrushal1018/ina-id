import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

function resolvePythonExecutable(): string | null {
  if (process.env.VERCEL === "1") return null;

  const candidates = [
    process.env.PYTHON_BIN,
    process.env.LOCALAPPDATA
      ? path.join(
          process.env.LOCALAPPDATA,
          "Programs",
          "Python",
          "Python312",
          "python.exe"
        )
      : null,
    "python",
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    if (candidate === "python") return candidate;
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Runs the 3-stage Python ID photo pipeline (rembg u2net_human_seg + MediaPipe FaceDetector + OpenCV FSRCNN_x3)
 * on a map of { key -> imageBuffer }. Returns a map of processed PNG buffers for keys that succeeded,
 * or an empty map when Python/dependencies are unavailable (e.g., on Vercel).
 */
export async function processPhotosWithPythonPipeline(
  photos: Map<string, { buffer: Buffer; ext: string }>
): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  if (photos.size === 0) return result;

  const pythonBin = resolvePythonExecutable();
  const scriptPath = path.join(process.cwd(), "image_hd_processor.py");
  if (!pythonBin || !fs.existsSync(scriptPath)) {
    return result;
  }

  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), "ina-id-py-"));
  const inDir = path.join(workDir, "in");
  const outDir = path.join(workDir, "out");
  await fsp.mkdir(inDir, { recursive: true });
  await fsp.mkdir(outDir, { recursive: true });

  try {
    for (const [key, item] of photos.entries()) {
      const ext = item.ext.startsWith(".") ? item.ext : `.${item.ext}`;
      await fsp.writeFile(path.join(inDir, `${key}${ext}`), item.buffer);
    }

    const ok = await new Promise<boolean>((resolve) => {
      const proc = spawn(
        pythonBin,
        [
          scriptPath,
          "--batch-dir",
          inDir,
          "--out-dir",
          outDir,
          "--width",
          "400",
          "--height",
          "500",
        ],
        {
          cwd: process.cwd(),
          windowsHide: true,
        }
      );

      const timer = setTimeout(() => {
        proc.kill();
        resolve(false);
      }, 180_000);

      proc.on("error", () => {
        clearTimeout(timer);
        resolve(false);
      });

      proc.on("close", (code) => {
        clearTimeout(timer);
        resolve(code === 0);
      });
    });

    if (!ok) return result;

    for (const key of photos.keys()) {
      const outPath = path.join(outDir, `${key}.png`);
      if (fs.existsSync(outPath)) {
        result.set(key, await fsp.readFile(outPath));
      }
    }
    return result;
  } catch {
    return result;
  } finally {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
