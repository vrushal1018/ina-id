"use client";

let upscalerPromise: Promise<{
  upscale: (
    img: HTMLImageElement | HTMLCanvasElement,
    options?: { output?: "base64" | "tensor"; patchSize?: number; padding?: number }
  ) => Promise<string>;
}> | null = null;

async function getUpscaler() {
  if (!upscalerPromise) {
    upscalerPromise = (async () => {
      const [{ default: Upscaler }, { default: x2 }] = await Promise.all([
        import("upscaler"),
        import("@upscalerjs/esrgan-slim/2x"),
      ]);
      return new Upscaler({ model: x2 }) as unknown as {
        upscale: (
          img: HTMLImageElement | HTMLCanvasElement,
          options?: {
            output?: "base64" | "tensor";
            patchSize?: number;
            padding?: number;
          }
        ) => Promise<string>;
      };
    })();
  }
  return upscalerPromise;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load employee photo"));
    img.src = src;
  });
}

/**
 * Upscales an employee photo using UpscalerJS (@upscalerjs/esrgan-slim 2x) in WebGL/browser.
 * Caps input width at 280px before 2x ESRGAN so output is ~500-560px crisp HD PNG.
 */
export async function upscalePhotoWithEsrgan(photoUrl: string): Promise<string> {
  const [upscaler, img] = await Promise.all([
    getUpscaler(),
    loadImage(photoUrl),
  ]);

  let input: HTMLImageElement | HTMLCanvasElement = img;
  if (img.naturalWidth > 280) {
    const scale = 280 / img.naturalWidth;
    const canvas = document.createElement("canvas");
    canvas.width = 280;
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      input = canvas;
    }
  }

  const dataUrl = await upscaler.upscale(input, {
    output: "base64",
    patchSize: 64,
    padding: 4,
  });
  return dataUrl;
}
