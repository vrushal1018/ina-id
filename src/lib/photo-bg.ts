import { PNG } from "pngjs";
import jpeg from "jpeg-js";
import { upscaleRgbaWithFsrcnnX3 } from "@/lib/fsrcnn";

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

export function rectifyScannedPhotoRgba(
  width: number,
  height: number,
  rgba: Buffer
): { width: number; height: number; rgba: Buffer } {
  if (width < 40 || height < 40) return { width, height, rgba };

  const isWhite = (x: number, y: number): boolean => {
    const i = (y * width + x) * 4;
    return rgba[i] > 224 && rgba[i + 1] > 224 && rgba[i + 2] > 224;
  };

  // Count white pixels on outer 2px border to see if this is a scanned photo on white paper
  let borderTotal = 0;
  let borderWhite = 0;
  for (let x = 0; x < width; x++) {
    borderTotal += 2;
    if (isWhite(x, 0)) borderWhite++;
    if (isWhite(x, height - 1)) borderWhite++;
  }
  for (let y = 0; y < height; y++) {
    borderTotal += 2;
    if (isWhite(0, y)) borderWhite++;
    if (isWhite(width - 1, y)) borderWhite++;
  }

  // If outer border isn't mostly white, no scanner paper border to rectify
  if (borderWhite / borderTotal < 0.45) {
    return { width, height, rgba };
  }

  // Collect boundary points of the tilted photo (ignore 1-2px dust specks by requiring 4+ non-white run)
  const pts: Array<{ x: number; y: number }> = [];
  for (let y = 1; y < height - 1; y++) {
    let run = 0;
    let firstX = -1;
    for (let x = 1; x < width - 1; x++) {
      if (!isWhite(x, y)) {
        if (run === 0) firstX = x;
        run++;
        if (run >= 4) {
          pts.push({ x: firstX, y });
          break;
        }
      } else {
        run = 0;
      }
    }
    run = 0;
    let lastX = -1;
    for (let x = width - 2; x >= 1; x--) {
      if (!isWhite(x, y)) {
        if (run === 0) lastX = x;
        run++;
        if (run >= 4) {
          pts.push({ x: lastX, y });
          break;
        }
      } else {
        run = 0;
      }
    }
  }

  if (pts.length < 20) return { width, height, rgba };

  // Find the 4 extreme corners of the tilted quadrilateral
  let tl = pts[0],
    br = pts[0],
    tr = pts[0],
    bl = pts[0];
  for (const p of pts) {
    if (p.x + p.y < tl.x + tl.y) tl = p;
    if (p.x + p.y > br.x + br.y) br = p;
    if (p.x - p.y > tr.x - tr.y) tr = p;
    if (p.x - p.y < bl.x - bl.y) bl = p;
  }

  // Sanity check: quadrilateral must cover a meaningful area (>= 35% of width and height)
  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

  if (
    Math.min(topW, botW) < width * 0.4 ||
    Math.min(leftH, rightH) < height * 0.4
  ) {
    return { width, height, rgba };
  }

  // Inset corners 3.5% toward center to cleanly remove any black scanner frame line
  const cx = (tl.x + tr.x + br.x + bl.x) / 4;
  const cy = (tl.y + tr.y + br.y + bl.y) / 4;
  const inset = (p: { x: number; y: number }, factor: number) => ({
    x: p.x + (cx - p.x) * factor,
    y: p.y + (cy - p.y) * factor,
  });

  const cTL = inset(tl, 0.04);
  const cTR = inset(tr, 0.04);
  const cBR = inset(br, 0.04);
  const cBL = inset(bl, 0.04);

  const outW = Math.max(40, Math.round((topW + botW) / 2));
  const outH = Math.max(40, Math.round((leftH + rightH) / 2));
  const out = Buffer.alloc(outW * outH * 4);

  // Bilinear quad-to-rectangle warp (deskews tilted photos cleanly)
  for (let y = 0; y < outH; y++) {
    const v = outH > 1 ? y / (outH - 1) : 0;
    const lx = cTL.x + (cBL.x - cTL.x) * v;
    const ly = cTL.y + (cBL.y - cTL.y) * v;
    const rx = cTR.x + (cBR.x - cTR.x) * v;
    const ry = cTR.y + (cBR.y - cTR.y) * v;

    for (let x = 0; x < outW; x++) {
      const u = outW > 1 ? x / (outW - 1) : 0;
      const sx = lx + (rx - lx) * u;
      const sy = ly + (ry - ly) * u;

      const x0 = Math.min(width - 2, Math.max(0, Math.floor(sx)));
      const y0 = Math.min(height - 2, Math.max(0, Math.floor(sy)));
      const fx = Math.min(1, Math.max(0, sx - x0));
      const fy = Math.min(1, Math.max(0, sy - y0));

      const i00 = (y0 * width + x0) * 4;
      const i10 = (y0 * width + (x0 + 1)) * 4;
      const i01 = ((y0 + 1) * width + x0) * 4;
      const i11 = ((y0 + 1) * width + (x0 + 1)) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const dst = (y * outW + x) * 4;
      out[dst] = clampByte(
        rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11
      );
      out[dst + 1] = clampByte(
        rgba[i00 + 1] * w00 +
          rgba[i10 + 1] * w10 +
          rgba[i01 + 1] * w01 +
          rgba[i11 + 1] * w11
      );
      out[dst + 2] = clampByte(
        rgba[i00 + 2] * w00 +
          rgba[i10 + 2] * w10 +
          rgba[i01 + 2] * w01 +
          rgba[i11 + 2] * w11
      );
      out[dst + 3] = 255;
    }
  }

  return { width: outW, height: outH, rgba: out };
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

  // Sample outer top-left and top-right corners (inset slightly past any 1-3px border, avoiding top-center hair)
  const xOff = Math.max(2, Math.floor(width * 0.04));
  const yOff = Math.max(2, Math.floor(height * 0.03));
  const sampleW = Math.max(3, Math.floor(width * 0.08));
  const sampleH = Math.max(2, Math.floor(height * 0.04));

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

  // Only replace if top-left and top-right corners share a reasonably similar background color
  if (colorDist(bgL[0], bgL[1], bgL[2], bgR[0], bgR[1], bgR[2]) > 120) {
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

  // Avoid wiping dark hair/shadows where hair touches the top corners,
  // while still allowing saturated dark colored studio backdrops (e.g. navy/royal blue)
  const bgLum = 0.299 * bgColor[0] + 0.587 * bgColor[1] + 0.114 * bgColor[2];
  const bgSat =
    Math.max(bgColor[0], bgColor[1], bgColor[2]) -
    Math.min(bgColor[0], bgColor[1], bgColor[2]);
  if ((bgLum < 50 && bgSat < 35) || (bgLum < 95 && bgSat < 30)) {
    return rgba;
  }

  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const isBg = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const HARD_THRESH = bgSat < 28 ? 32 : 76;
  const SOFT_THRESH = bgSat < 28 ? 48 : 104;
  const protectSkin = !(bgColor[0] > bgColor[2] + 25);

  const isDarkHairPixel = (p: number): boolean => {
    const r = rgba[p],
      g = rgba[p + 1],
      b = rgba[p + 2];
    const pLum = 0.299 * r + 0.587 * g + 0.114 * b;
    const pSat = Math.max(r, g, b) - Math.min(r, g, b);
    return pLum < 80 && pSat < 35;
  };

  const isSkinPixel = (p: number): boolean => {
    if (!protectSkin) return false;
    const r = rgba[p],
      g = rgba[p + 1],
      b = rgba[p + 2];
    return (
      r > 95 &&
      g > 40 &&
      b > 20 &&
      r > g &&
      r > b &&
      r - g > 15 &&
      r - b > 22
    );
  };

  const bgDist = (p: number): number => {
    const r = rgba[p],
      g = rgba[p + 1],
      b = rgba[p + 2];
    return Math.min(
      colorDist(r, g, b, bgL[0], bgL[1], bgL[2]),
      colorDist(r, g, b, bgR[0], bgR[1], bgR[2])
    );
  };

  const trySeed = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = y * width + x;
    if (visited[idx]) return;
    const p = idx * 4;
    if (isDarkHairPixel(p) || isSkinPixel(p)) return;
    if (bgDist(p) <= HARD_THRESH) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed from top edge (plus inset in case of thin border) and upper 70% of left/right edges
  for (let x = 0; x < width; x++) {
    for (let sy = 0; sy <= yOff + 2; sy++) {
      trySeed(x, sy);
    }
  }
  const sideMaxY = Math.floor(height * 0.7);
  for (let y = 0; y < sideMaxY; y++) {
    for (let sx = 0; sx <= xOff + 2; sx++) {
      trySeed(sx, y);
      trySeed(width - 1 - sx, y);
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
      if (isDarkHairPixel(np) || isSkinPixel(np)) continue;

      if (bgDist(np) <= HARD_THRESH) {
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
      if (touchesBg && !isDarkHairPixel(p) && !isSkinPixel(p)) {
        const d = bgDist(p);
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
 * Centers a portrait headshot horizontally on a white background by computing the
 * foreground (non-white) horizontal centroid in the upper-middle 12%..72% band and
 * trimming/padding symmetrically so the person is centered in the card photo box.
 */
export function centerHeadshotAfterWhiteBg(
  width: number,
  height: number,
  rgba: Buffer
): { width: number; height: number; rgba: Buffer } {
  if (width < 40 || height < 40) return { width, height, rgba };

  const yStart = Math.floor(height * 0.12);
  const yEnd = Math.floor(height * 0.72);
  let fgCount = 0;
  let sumX = 0;

  for (let y = yStart; y < yEnd; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const isWhite = rgba[p] > 238 && rgba[p + 1] > 238 && rgba[p + 2] > 238;
      if (!isWhite) {
        fgCount++;
        sumX += x;
      }
    }
  }

  let outW = width;
  let outH = height;
  let outRgba = rgba;

  if (fgCount >= 40) {
    const cx = sumX / fgCount;
    const mid = width / 2;
    const shift = cx - mid;

    if (Math.abs(shift) >= width * 0.03) {
      // Trim excess from the side opposite the shift (capped at 14% to never clip shoulders/ears)
      const maxTrim = Math.floor(width * 0.14);
      const trim = Math.min(Math.round(Math.abs(shift) * 1.5), maxTrim);
      const left = shift > 0 ? trim : 0;
      const right = shift < 0 ? width - 1 - trim : width - 1;
      const newW = right - left + 1;
      if (newW >= 36 && newW !== width) {
        const trimmed = Buffer.alloc(newW * height * 4);
        for (let y = 0; y < height; y++) {
          const srcStart = (y * width + left) * 4;
          rgba.copy(trimmed, y * newW * 4, srcStart, srcStart + newW * 4);
        }
        outW = newW;
        outRgba = trimmed;
      }
    }
  }

  // Ensure clean white headroom above hair when the head touches the top edge
  let firstNonWhiteY = outH;
  const checkLimitY = Math.floor(outH * 0.12);
  const xMargin = Math.floor(outW * 0.1);
  for (let y = 0; y < checkLimitY; y++) {
    let rowHasFg = false;
    for (let x = xMargin; x < outW - xMargin; x++) {
      const p = (y * outW + x) * 4;
      if (outRgba[p] <= 235 || outRgba[p + 1] <= 235 || outRgba[p + 2] <= 235) {
        rowHasFg = true;
        break;
      }
    }
    if (rowHasFg) {
      firstNonWhiteY = y;
      break;
    }
  }

  const minHeadroom = Math.round(outH * 0.08);
  if (firstNonWhiteY < minHeadroom) {
    const padTop = Math.round(outH * 0.12) - firstNonWhiteY;
    const padSide = Math.round(padTop * 0.55);
    const paddedW = outW + padSide * 2;
    const paddedH = outH + padTop;
    const padded = Buffer.alloc(paddedW * paddedH * 4, 255);
    for (let y = 0; y < outH; y++) {
      const srcStart = y * outW * 4;
      const dstStart = ((y + padTop) * paddedW + padSide) * 4;
      outRgba.copy(padded, dstStart, srcStart, srcStart + outW * 4);
    }
    return { width: paddedW, height: paddedH, rgba: padded };
  }

  return { width: outW, height: outH, rgba: outRgba };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function catmullRomWeight(t: number): number {
  const a = -0.5;
  const x = Math.abs(t);
  if (x <= 1) {
    return (a + 2) * x * x * x - (a + 3) * x * x + 1;
  }
  if (x < 2) {
    return a * x * x * x - 5 * a * x * x + 8 * a * x - 4 * a;
  }
  return 0;
}

function upscaleBicubic(
  width: number,
  height: number,
  rgba: Buffer,
  targetWidth: number
): { width: number; height: number; rgba: Buffer } {
  if (width >= targetWidth) return { width, height, rgba };
  const scale = targetWidth / width;
  const newW = targetWidth;
  const newH = Math.max(1, Math.round(height * scale));
  const out = Buffer.alloc(newW * newH * 4);

  for (let y = 0; y < newH; y++) {
    const srcY = (y + 0.5) / scale - 0.5;
    const iy = Math.floor(srcY);
    const fy = srcY - iy;

    for (let x = 0; x < newW; x++) {
      const srcX = (x + 0.5) / scale - 0.5;
      const ix = Math.floor(srcX);
      const fx = srcX - ix;

      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        wSum = 0;

      for (let ky = -1; ky <= 2; ky++) {
        const wy = catmullRomWeight(ky - fy);
        const sy = Math.min(height - 1, Math.max(0, iy + ky));
        for (let kx = -1; kx <= 2; kx++) {
          const w = wy * catmullRomWeight(kx - fx);
          const sx = Math.min(width - 1, Math.max(0, ix + kx));
          const idx = (sy * width + sx) * 4;
          r += rgba[idx] * w;
          g += rgba[idx + 1] * w;
          b += rgba[idx + 2] * w;
          a += rgba[idx + 3] * w;
          wSum += w;
        }
      }

      const dst = (y * newW + x) * 4;
      if (wSum !== 0) {
        out[dst] = clampByte(r / wSum);
        out[dst + 1] = clampByte(g / wSum);
        out[dst + 2] = clampByte(b / wSum);
        out[dst + 3] = clampByte(a / wSum);
      }
    }
  }

  return { width: newW, height: newH, rgba: out };
}

/**
 * Fast edge-preserving smoothing (range-weighted 3x3 filter) to remove scanner
 * grain and compression blockiness on skin/clothes while keeping edges crisp.
 */
function bilateralCleanPass(
  w: number,
  h: number,
  buf: Buffer,
  lum: Float32Array
): Buffer {
  const out = Buffer.from(buf);
  const sigmaRange = 22;
  const invTwoSigmaSq = 1 / (2 * sigmaRange * sigmaRange);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      if (buf[p] > 248 && buf[p + 1] > 248 && buf[p + 2] > 248) continue;

      const centerL = lum[idx];
      let rSum = 0,
        gSum = 0,
        bSum = 0,
        wSum = 0;

      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const nIdx = (y + ky) * w + (x + kx);
          const np = nIdx * 4;
          const dL = lum[nIdx] - centerL;
          const spatial = kx === 0 && ky === 0 ? 1.5 : kx === 0 || ky === 0 ? 1.0 : 0.7;
          const weight = spatial * Math.exp(-(dL * dL) * invTwoSigmaSq);
          rSum += buf[np] * weight;
          gSum += buf[np + 1] * weight;
          bSum += buf[np + 2] * weight;
          wSum += weight;
        }
      }

      if (wSum > 0) {
        out[p] = clampByte(rSum / wSum);
        out[p + 1] = clampByte(gSum / wSum);
        out[p + 2] = clampByte(bSum / wSum);
      }
    }
  }
  return out;
}

/**
 * Enhances low-resolution / blurry portrait photos with an HD print layer:
 * 1. Bicubic upscaling to >= 420px width (550+ DPI for 19.5mm card box)
 * 2. Gentle tonal contrast stretch on non-white foreground pixels
 * 3. Edge-preserving bilateral denoise to remove scanner/compression grain
 * 4. Dual-strength luminance unsharp mask for crisp HD facial details
 */
function downscaleArea(
  width: number,
  height: number,
  rgba: Buffer,
  targetWidth: number
): { width: number; height: number; rgba: Buffer } {
  if (width <= targetWidth) return { width, height, rgba };
  const scale = targetWidth / width;
  const newW = targetWidth;
  const newH = Math.max(1, Math.round(height * scale));
  const out = Buffer.alloc(newW * newH * 4);

  for (let y = 0; y < newH; y++) {
    const sy0 = (y / newH) * height;
    const sy1 = ((y + 1) / newH) * height;
    const yStart = Math.floor(sy0);
    const yEnd = Math.min(height - 1, Math.floor(sy1));
    for (let x = 0; x < newW; x++) {
      const sx0 = (x / newW) * width;
      const sx1 = ((x + 1) / newW) * width;
      const xStart = Math.floor(sx0);
      const xEnd = Math.min(width - 1, Math.floor(sx1));

      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        wSum = 0;
      for (let sy = yStart; sy <= yEnd; sy++) {
        const wy = Math.min(sy1, sy + 1) - Math.max(sy0, sy);
        if (wy <= 0) continue;
        for (let sx = xStart; sx <= xEnd; sx++) {
          const wx = Math.min(sx1, sx + 1) - Math.max(sx0, sx);
          if (wx <= 0) continue;
          const w = wx * wy;
          const p = (sy * width + sx) * 4;
          r += rgba[p] * w;
          g += rgba[p + 1] * w;
          b += rgba[p + 2] * w;
          a += rgba[p + 3] * w;
          wSum += w;
        }
      }
      const dst = (y * newW + x) * 4;
      if (wSum > 0) {
        out[dst] = clampByte(r / wSum);
        out[dst + 1] = clampByte(g / wSum);
        out[dst + 2] = clampByte(b / wSum);
        out[dst + 3] = clampByte(a / wSum);
      }
    }
  }
  return { width: newW, height: newH, rgba: out };
}

export function enhancePortraitForPrintRgba(
  width: number,
  height: number,
  rgba: Buffer
): { width: number; height: number; rgba: Buffer } {
  if (width < 20 || height < 20) return { width, height, rgba };

  // 1. Upscale low-res images using FSRCNN_x3.pb (3x AI super-resolution + INTER_AREA downscale)
  //    with fallback to Catmull-Rom bicubic if the model file is unavailable.
  let up: { width: number; height: number; rgba: Buffer };
  if (width < 420) {
    const fsrcnn = upscaleRgbaWithFsrcnnX3(width, height, rgba);
    if (fsrcnn) {
      up =
        fsrcnn.width > 540
          ? downscaleArea(fsrcnn.width, fsrcnn.height, fsrcnn.rgba, 480)
          : fsrcnn;
    } else {
      const targetW = Math.min(460, Math.max(400, width * 3));
      up = upscaleBicubic(width, height, rgba, targetW);
    }
  } else {
    up = { width, height, rgba };
  }
  const w = up.width;
  const h = up.height;
  let buf = up.rgba;
  const total = w * h;

  // 2. Compute luminance & gentle foreground auto-levels (ignore pure white background)
  const lum = new Float32Array(total);
  const hist = new Int32Array(256);
  let fgCount = 0;

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const yVal = 0.299 * buf[p] + 0.587 * buf[p + 1] + 0.114 * buf[p + 2];
    lum[i] = yVal;
    const isWhiteBg = buf[p] > 248 && buf[p + 1] > 248 && buf[p + 2] > 248;
    if (!isWhiteBg) {
      hist[Math.min(255, Math.max(0, Math.round(yVal)))]++;
      fgCount++;
    }
  }

  if (fgCount > 50) {
    let low = 0,
      high = 255,
      acc = 0;
    const lowCut = fgCount * 0.02;
    const highCut = fgCount * 0.98;
    for (let k = 0; k < 256; k++) {
      acc += hist[k];
      if (acc >= lowCut) {
        low = k;
        break;
      }
    }
    acc = 0;
    for (let k = 255; k >= 0; k--) {
      acc += hist[k];
      if (acc >= fgCount - highCut) {
        high = k;
        break;
      }
    }

    // Apply gentle stretch only if photo is noticeably dark or low-contrast
    const span = high - low;
    if (span > 25 && (low > 28 || high < 215)) {
      const targetLow = Math.min(low, 14);
      const targetHigh = Math.max(high, 232);
      const gain = Math.min(1.45, (targetHigh - targetLow) / span);
      for (let i = 0; i < total; i++) {
        const p = i * 4;
        if (buf[p] > 248 && buf[p + 1] > 248 && buf[p + 2] > 248) continue;
        const oldL = lum[i];
        if (oldL <= 1) continue;
        const newL = Math.min(250, Math.max(0, (oldL - low) * gain + targetLow));
        // Blend 60% toward enhanced tone for natural look
        const blendedL = oldL * 0.4 + newL * 0.6;
        const ratio = blendedL / oldL;
        buf[p] = clampByte(buf[p] * ratio);
        buf[p + 1] = clampByte(buf[p + 1] * ratio);
        buf[p + 2] = clampByte(buf[p + 2] * ratio);
        lum[i] = blendedL;
      }
    }
  }

  // 3. Edge-preserving bilateral HD denoise pass (smooths grain, keeps edges sharp)
  buf = bilateralCleanPass(w, h, buf, lum);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    lum[i] = 0.299 * buf[p] + 0.587 * buf[p + 1] + 0.114 * buf[p + 2];
  }

  // 4. Crisp HD Luminance Unsharp Mask (keep pure white bg untouched)
  const out = Buffer.from(buf);
  const amount = 0.85;
  const threshold = 2.5;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      if (buf[p] > 248 && buf[p + 1] > 248 && buf[p + 2] > 248) continue;

      const blur =
        (lum[(y - 1) * w + (x - 1)] +
          2 * lum[(y - 1) * w + x] +
          lum[(y - 1) * w + (x + 1)] +
          2 * lum[y * w + (x - 1)] +
          4 * lum[idx] +
          2 * lum[y * w + (x + 1)] +
          lum[(y + 1) * w + (x - 1)] +
          2 * lum[(y + 1) * w + x] +
          lum[(y + 1) * w + (x + 1)]) /
        16;

      const diff = lum[idx] - blur;
      if (Math.abs(diff) > threshold) {
        const delta = diff * amount;
        out[p] = clampByte(buf[p] + delta);
        out[p + 1] = clampByte(buf[p + 1] + delta);
        out[p + 2] = clampByte(buf[p + 2] + delta);
      }
    }
  }

  return { width: w, height: h, rgba: out };
}

/**
 * Converts a PNG or JPEG buffer so any studio background is replaced with white (#FFFFFF)
 * and the portrait is enhanced for crisp 300-DPI printing.
 * Returns a PNG buffer (or null if unsupported format).
 */
export function convertImageToWhiteBgPng(
  buffer: Buffer,
  extOrMime: string,
  options?: { skipEnhance?: boolean }
): Buffer | null {
  try {
    const lower = extOrMime.toLowerCase();
    if (lower.includes("png")) {
      const parsed = PNG.sync.read(buffer);
      const whiteRgba = replaceStudioBgWithWhiteRgba(
        parsed.width,
        parsed.height,
        Buffer.from(parsed.data)
      );
      const finalImg = options?.skipEnhance
        ? { width: parsed.width, height: parsed.height, rgba: whiteRgba }
        : enhancePortraitForPrintRgba(parsed.width, parsed.height, whiteRgba);
      const outPng = new PNG({
        width: finalImg.width,
        height: finalImg.height,
      });
      outPng.data = finalImg.rgba;
      return PNG.sync.write(outPng);
    }

    if (lower.includes("jpg") || lower.includes("jpeg")) {
      const decoded = jpeg.decode(buffer, { useTArray: true });
      const whiteRgba = replaceStudioBgWithWhiteRgba(
        decoded.width,
        decoded.height,
        Buffer.from(decoded.data)
      );
      const finalImg = options?.skipEnhance
        ? { width: decoded.width, height: decoded.height, rgba: whiteRgba }
        : enhancePortraitForPrintRgba(decoded.width, decoded.height, whiteRgba);
      const png = new PNG({ width: finalImg.width, height: finalImg.height });
      png.data = finalImg.rgba;
      return PNG.sync.write(png);
    }
  } catch {
    return null;
  }
  return null;
}
