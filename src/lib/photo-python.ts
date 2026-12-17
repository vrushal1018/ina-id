import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

interface WorkerPending {
  resolve: (ok: boolean) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface PersistentPythonWorker {
  proc: ChildProcessWithoutNullStreams;
  ready: Promise<boolean>;
  pending: Map<string, WorkerPending>;
  buffer: string;
}

declare global {
  var __inaPyWorker: PersistentPythonWorker | undefined;
}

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

export function isPythonPipelineAvailable(): boolean {
  const pythonBin = resolvePythonExecutable();
  const scriptPath = path.join(process.cwd(), "image_hd_processor.py");
  return Boolean(pythonBin && fs.existsSync(scriptPath));
}

function getOrStartWorker(
  pythonBin: string,
  scriptPath: string
): PersistentPythonWorker {
  const existing = globalThis.__inaPyWorker;
  if (existing && !existing.proc.killed && existing.proc.exitCode === null) {
    return existing;
  }

  const proc = spawn(pythonBin, [scriptPath, "--worker"], {
    cwd: process.cwd(),
    windowsHide: true,
  });

  const pending = new Map<string, WorkerPending>();
  let resolveReady!: (ok: boolean) => void;
  const ready = new Promise<boolean>((r) => {
    resolveReady = r;
  });
  let isReadyResolved = false;

  const worker: PersistentPythonWorker = {
    proc,
    ready,
    pending,
    buffer: "",
  };

  const readyTimer = setTimeout(() => {
    if (!isReadyResolved) {
      isReadyResolved = true;
      resolveReady(false);
    }
  }, 60_000);

  proc.stdout.on("data", (chunk: Buffer) => {
    worker.buffer += chunk.toString("utf8");
    let nlIdx = worker.buffer.indexOf("\n");
    while (nlIdx !== -1) {
      const line = worker.buffer.slice(0, nlIdx).trim();
      worker.buffer = worker.buffer.slice(nlIdx + 1);
      if (line) {
        try {
          const msg = JSON.parse(line) as {
            ready?: boolean;
            id?: string;
            ok?: boolean;
          };
          if (msg.ready && !isReadyResolved) {
            isReadyResolved = true;
            clearTimeout(readyTimer);
            resolveReady(true);
          } else if (msg.id && pending.has(msg.id)) {
            const p = pending.get(msg.id)!;
            pending.delete(msg.id);
            clearTimeout(p.timer);
            p.resolve(Boolean(msg.ok));
          }
        } catch {
          // Ignore non-JSON log lines on stdout
        }
      }
      nlIdx = worker.buffer.indexOf("\n");
    }
  });

  const cleanup = () => {
    clearTimeout(readyTimer);
    if (!isReadyResolved) {
      isReadyResolved = true;
      resolveReady(false);
    }
    for (const [id, p] of pending.entries()) {
      clearTimeout(p.timer);
      p.resolve(false);
      pending.delete(id);
    }
    if (globalThis.__inaPyWorker === worker) {
      globalThis.__inaPyWorker = undefined;
    }
  };

  proc.on("error", cleanup);
  proc.on("exit", cleanup);

  globalThis.__inaPyWorker = worker;
  return worker;
}

/**
 * Runs the 3-stage Python ID photo pipeline (rembg u2net_human_seg + MediaPipe FaceDetector + OpenCV FSRCNN_x3)
 * using a warm persistent worker process so models load once and stay in memory across uploads.
 * Returns an empty map when Python/dependencies are unavailable (e.g., on Vercel).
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
    await Promise.all(
      Array.from(photos.entries()).map(([key, item]) => {
        const ext = item.ext.startsWith(".") ? item.ext : `.${item.ext}`;
        return fsp.writeFile(path.join(inDir, `${key}${ext}`), item.buffer);
      })
    );

    const worker = getOrStartWorker(pythonBin, scriptPath);
    const isReady = await worker.ready;
    if (!isReady) return result;

    const reqId = crypto.randomUUID();
    const ok = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        worker.pending.delete(reqId);
        resolve(false);
      }, 180_000);
      worker.pending.set(reqId, { resolve, timer });
      worker.proc.stdin.write(
        JSON.stringify({
          id: reqId,
          batch_dir: inDir,
          out_dir: outDir,
          width: 400,
          height: 500,
        }) + "\n"
      );
    });

    if (!ok) return result;

    await Promise.all(
      Array.from(photos.keys()).map(async (key) => {
        const outPath = path.join(outDir, `${key}.png`);
        if (fs.existsSync(outPath)) {
          result.set(key, await fsp.readFile(outPath));
        }
      })
    );
    return result;
  } catch {
    return result;
  } finally {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
