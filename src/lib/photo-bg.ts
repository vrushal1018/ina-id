import { PNG } from "pngjs";
import jpeg from "jpeg-js";

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function median(arr: number[]): number {
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 255;
}

/**
 * Replaces uniform colored/gray studio backgrounds connected to the outer top/left/right
 * borders with pure white (#FFFFFF) using edge-seeded BFS flood-fill + soft edge feathering.
 */
export function replaceStudioBgWithWhiteRgba(
  width: number,
  height: number,
  rgba: Buffer
): Buffer {
  if (width < 20 || height < 20) return rgba;

  // Sample top-left and top-right border regions to estimate background color
  const tlR: number[] = [];
  const tlG: number[] = [];
  const tlB: number[] = [];
  const trR: number[] = [];
  const trG: number[] = [];
  const trB: number[] = [];

  const xOff = Math.max(2, Math.floor(width * 0.04));
  const yOff = Math.max(2, Math.floor(height * 0.03));
  const sampleW = Math.max(4, Math.floor(width * 0.14));
  const sampleH = Math.max(4, Math.floor(height * 0.08));

  for (let y = yOff; y < Math.min(height, yOff + sampleH); y++) {
    for (let x = xOff; x < Math.min(width, xOff + sampleW); x++) {
      const iL = (y * width + x) * 4;
      tlR.push(rgba[iL]);
      tlG.push(rgba[iL + 1]);
      tlB.push(rgba[iL + 2]);

      const iR = (y * width + (width - 1 - x)) * 4;
      trR.push(rgba[iR]);
      trG.push(rgba[iR + 1]);
      trB.push(rgba[iR + 2]);
    }
  }

  const bgL = [median(tlR), median(tlG), median(tlB)];
  const bgR = [median(trR), median(trG), median(trB)];

  // Only replace if top-left and top-right corners share a similar background color
  if (colorDist(bgL[0], bgL[1], bgL[2], bgR[0], bgR[1], bgR[2]) > 75) {
    return rgba;
  }

  const bgColor = [
    Math.round((bgL[0] + bgR[0]) / 2),
    Math.round((bgL[1] + bgR[1]) / 2),
    Math.round((bgL[2] + bgR[2]) / 2),
  ];

  // If already pure white, skip
  if (bgColor[0] > 246 && bgColor[1] > 246 && bgColor[2] > 246) {
    return rgba;
  }

  // Avoid wiping very dark images where hair/shadow fills the corners
  const bgLum = 0.299 * bgColor[0] + 0.587 * bgColor[1] + 0.114 * bgColor[2];
  if (bgLum < 45) {
    return rgba;
  }

  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const isBg = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const HARD_THRESH = 58;
  const SOFT_THRESH = 80;

  const trySeed = (x: number, y: number) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    const p = idx * 4;
    const d = colorDist(
      rgba[p],
      rgba[p + 1],
      rgba[p + 2],
      bgColor[0],
      bgColor[1],
      bgColor[2]
    );
    if (d <= HARD_THRESH) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed from top edge (plus slight inset in case of 1-2px border) and upper 65% of left/right edges
  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, 1);
    if (yOff < height) trySeed(x, yOff);
  }
  const sideMaxY = Math.floor(height * 0.65);
  for (let y = 0; y < sideMaxY; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
    if (xOff < width) {
      trySeed(xOff, y);
      trySeed(width - 1 - xOff, y);
    }
  }

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;

    for (let k = 0; k < 4; k++) {
      const nx = cx + dx[k];
      const ny = cy + dy[k];
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;

      const np = nIdx * 4;
      const d = colorDist(
        rgba[np],
        rgba[np + 1],
        rgba[np + 2],
        bgColor[0],
        bgColor[1],
        bgColor[2]
      );

      if (d <= HARD_THRESH) {
        isBg[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  // Safety guard: only apply if background is between 3% and 78% of image
  const bgRatio = tail / totalPixels;
  if (bgRatio < 0.03 || bgRatio > 0.78) {
    return rgba;
  }

  const out = Buffer.from(rgba);
  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    if (isBg[i]) {
      out[p] = 255;
      out[p + 1] = 255;
      out[p + 2] = 255;
      out[p + 3] = 255;
    } else {
      // Soft feather pixels immediately adjacent to background
      const x = i % width;
      const y = (i - x) / width;
      let touchesBg = false;
      for (let k = 0; k < 4; k++) {
        const nx = x + dx[k];
        const ny = y + dy[k];
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
          if (isBg[ny * width + nx]) {
            touchesBg = true;
            break;
          }
        }
      }
      if (touchesBg) {
        const d = colorDist(
          out[p],
          out[p + 1],
          out[p + 2],
          bgColor[0],
          bgColor[1],
          bgColor[2]
        );
        if (d <= SOFT_THRESH) {
          const blend = Math.max(0, Math.min(1, (SOFT_THRESH - d) / (SOFT_THRESH - HARD_THRESH + 1)));
          out[p] = Math.round(out[p] + (255 - out[p]) * blend * 0.75);
          out[p + 1] = Math.round(out[p + 1] + (255 - out[p + 1]) * blend * 0.75);
          out[p + 2] = Math.round(out[p + 2] + (255 - out[p + 2]) * blend * 0.75);
        }
      }
    }
  }

  return out;
}

/**
 * Converts a PNG or JPEG buffer so any studio background is replaced with white (#FFFFFF).
 * Returns a PNG buffer (or null if unsupported format).
 */
export function convertImageToWhiteBgPng(
  buffer: Buffer,
  extOrMime: string
): Buffer | null {
  try {
    const lower = extOrMime.toLowerCase();
    if (lower.includes("png")) {
      const parsed = PNG.sync.read(buffer);
      const outRgba = replaceStudioBgWithWhiteRgba(
        parsed.width,
        parsed.height,
        Buffer.from(parsed.data)
      );
      parsed.data = outRgba;
      return PNG.sync.write(parsed);
    }

    if (lower.includes("jpg") || lower.includes("jpeg")) {
      const decoded = jpeg.decode(buffer, { useTArray: true });
      const outRgba = replaceStudioBgWithWhiteRgba(
        decoded.width,
        decoded.height,
        Buffer.from(decoded.data)
      );
      const png = new PNG({ width: decoded.width, height: decoded.height });
      png.data = outRgba;
      return PNG.sync.write(png);
    }
  } catch {
    return null;
  }
  return null;
}
