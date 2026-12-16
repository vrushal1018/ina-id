import zlib from "node:zlib";
import {
  centerHeadshotAfterWhiteBg,
  enhancePortraitForPrintRgba,
  rectifyScannedPhotoRgba,
  replaceStudioBgWithWhiteRgba,
} from "@/lib/photo-bg";

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function trimScannerMargins(
  width: number,
  height: number,
  rgba: Buffer
): { width: number; height: number; rgba: Buffer } {
  const isNearWhite = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    return rgba[idx] > 232 && rgba[idx + 1] > 232 && rgba[idx + 2] > 232;
  };

  const isMarginRow = (y: number): boolean => {
    let whiteCount = 0;
    for (let x = 0; x < width; x++) {
      if (isNearWhite(x, y)) whiteCount++;
    }
    return whiteCount / width >= 0.9;
  };

  const isMarginCol = (x: number, yStart: number, yEnd: number): boolean => {
    let whiteCount = 0;
    const h = yEnd - yStart + 1;
    for (let y = yStart; y <= yEnd; y++) {
      if (isNearWhite(x, y)) whiteCount++;
    }
    return whiteCount / h >= 0.9;
  };

  let top = 0;
  let bottom = height - 1;
  let left = 0;
  let right = width - 1;

  const maxTrimY = Math.floor(height * 0.12);
  const maxTrimX = Math.floor(width * 0.12);

  while (top < maxTrimY && isMarginRow(top)) top++;
  while (bottom > height - 1 - maxTrimY && bottom > top + 20 && isMarginRow(bottom))
    bottom--;
  while (left < maxTrimX && isMarginCol(left, top, bottom)) left++;
  while (right > width - 1 - maxTrimX && right > left + 20 && isMarginCol(right, top, bottom))
    right--;

  let newW = right - left + 1;
  let newH = bottom - top + 1;
  if (newW < 30 || newH < 30) {
    return { width, height, rgba };
  }

  // Apply a small inner safety inset (5% X, 4% Y) when trimmed to shave off tilted scanner frame lines
  if (newW < width || newH < height) {
    const insetX = Math.min(Math.floor(newW * 0.05), 8);
    const insetY = Math.min(Math.floor(newH * 0.04), 8);
    if (newW - insetX * 2 >= 40 && newH - insetY * 2 >= 40) {
      left += insetX;
      right -= insetX;
      top += insetY;
      bottom -= insetY;
      newW = right - left + 1;
      newH = bottom - top + 1;
    }
  }

  if (newW === width && newH === height) {
    return { width, height, rgba };
  }

  const cropped = Buffer.alloc(newW * newH * 4);
  for (let y = 0; y < newH; y++) {
    const srcStart = ((top + y) * width + left) * 4;
    rgba.copy(cropped, y * newW * 4, srcStart, srcStart + newW * 4);
  }
  return centerSubjectHorizontally(newW, newH, cropped);
}

function centerSubjectHorizontally(
  width: number,
  height: number,
  rgba: Buffer
): { width: number; height: number; rgba: Buffer } {
  if (width < 40 || height < 40) return { width, height, rgba };

  const lum = (x: number, y: number): number => {
    const i = (y * width + x) * 4;
    return 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  };

  const yStart = Math.floor(height * 0.15);
  const yEnd = Math.floor(height * 0.75);
  let totalEnergy = 0;
  let weightedX = 0;

  for (let x = 2; x < width - 2; x++) {
    let colE = 0;
    for (let y = yStart; y < yEnd; y++) {
      colE += Math.abs(lum(x, y) - lum(x - 1, y));
    }
    // Suppress weak background noise
    const avgE = colE / (yEnd - yStart);
    if (avgE > 4) {
      totalEnergy += colE;
      weightedX += x * colE;
    }
  }

  if (totalEnergy <= 0) return { width, height, rgba };

  const cx = weightedX / totalEnergy;
  const mid = width / 2;
  const shift = cx - mid;

  // Only re-center gently if significantly off-center, without over-cropping the subject
  if (Math.abs(shift) < width * 0.06) {
    return { width, height, rgba };
  }

  const maxTrim = Math.floor(width * 0.08);
  const trimAmount = Math.min(Math.round(Math.abs(shift) * 1.4), maxTrim);
  const left = shift > 0 ? trimAmount : 0;
  const right = shift < 0 ? width - 1 - trimAmount : width - 1;
  const newW = right - left + 1;
  if (newW < 36 || newW === width) return { width, height, rgba };

  const out = Buffer.alloc(newW * height * 4);
  for (let y = 0; y < height; y++) {
    const srcStart = (y * width + left) * 4;
    rgba.copy(out, y * newW * 4, srcStart, srcStart + newW * 4);
  }
  return { width: newW, height, rgba: out };
}

function encodeRgbaToPng(width: number, height: number, rgba: Buffer): Buffer {
  const rectified = rectifyScannedPhotoRgba(width, height, rgba);
  const whiteBg = replaceStudioBgWithWhiteRgba(
    rectified.width,
    rectified.height,
    rectified.rgba
  );
  const centered = centerHeadshotAfterWhiteBg(
    rectified.width,
    rectified.height,
    whiteBg
  );
  const enhanced = enhancePortraitForPrintRgba(
    centered.width,
    centered.height,
    centered.rgba
  );
  width = enhanced.width;
  height = enhanced.height;
  rgba = enhanced.rgba;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function dibToPng(bmi: Buffer, bits: Buffer): Buffer | null {
  if (bmi.length < 40) return null;
  const biSize = bmi.readUInt32LE(0);
  const width = bmi.readInt32LE(4);
  const rawHeight = bmi.readInt32LE(8);
  const bitCount = bmi.readUInt16LE(14);
  const compression = bmi.readUInt32LE(16);

  if (width <= 0 || rawHeight === 0) return null;
  // Support uncompressed BI_RGB (0) and BI_BITFIELDS (3)
  if (compression !== 0 && compression !== 3) return null;

  const height = Math.abs(rawHeight);
  const topDown = rawHeight < 0;
  const rowStride = Math.floor((width * bitCount + 31) / 32) * 4;
  if (bits.length < rowStride * height) return null;

  const rgba = Buffer.alloc(width * height * 4);
  let hasNonZeroAlpha = false;

  if (bitCount === 32) {
    for (let y = 0; y < height; y++) {
      const srcY = topDown ? y : height - 1 - y;
      const srcRow = srcY * rowStride;
      const dstRow = y * width * 4;
      for (let x = 0; x < width; x++) {
        const s = srcRow + x * 4;
        const d = dstRow + x * 4;
        const b = bits[s];
        const g = bits[s + 1];
        const r = bits[s + 2];
        const a = bits[s + 3];
        if (a !== 0) hasNonZeroAlpha = true;
        rgba[d] = r;
        rgba[d + 1] = g;
        rgba[d + 2] = b;
        rgba[d + 3] = a;
      }
    }
    if (!hasNonZeroAlpha) {
      for (let i = 3; i < rgba.length; i += 4) {
        rgba[i] = 255;
      }
    }
    return encodeRgbaToPng(width, height, rgba);
  }

  if (bitCount === 24) {
    for (let y = 0; y < height; y++) {
      const srcY = topDown ? y : height - 1 - y;
      const srcRow = srcY * rowStride;
      const dstRow = y * width * 4;
      for (let x = 0; x < width; x++) {
        const s = srcRow + x * 3;
        const d = dstRow + x * 4;
        rgba[d] = bits[s + 2];
        rgba[d + 1] = bits[s + 1];
        rgba[d + 2] = bits[s];
        rgba[d + 3] = 255;
      }
    }
    return encodeRgbaToPng(width, height, rgba);
  }

  if (bitCount === 8) {
    const colorsUsed = bmi.readUInt32LE(32) || 256;
    const paletteOffset = biSize;
    for (let y = 0; y < height; y++) {
      const srcY = topDown ? y : height - 1 - y;
      const srcRow = srcY * rowStride;
      const dstRow = y * width * 4;
      for (let x = 0; x < width; x++) {
        const idx = bits[srcRow + x];
        const d = dstRow + x * 4;
        if (idx < colorsUsed && paletteOffset + idx * 4 + 3 < bmi.length) {
          const p = paletteOffset + idx * 4;
          rgba[d] = bmi[p + 2];
          rgba[d + 1] = bmi[p + 1];
          rgba[d + 2] = bmi[p];
          rgba[d + 3] = 255;
        } else {
          rgba[d + 3] = 255;
        }
      }
    }
    return encodeRgbaToPng(width, height, rgba);
  }

  return null;
}

/**
 * Converts an EMF (Windows Enhanced Metafile) buffer into a PNG buffer.
 * Supports EMR_STRETCHDIBITS (81) and EMR_BITBLT (76), plus embedded PNG/JPEG payloads.
 */
export function convertEmfToPng(emfBuf: Buffer): Buffer | null {
  if (emfBuf.length < 44) return null;

  // Check if it's an EMF (record type 1 = EMR_HEADER)
  if (emfBuf.readUInt32LE(0) !== 1) return null;

  let offset = 0;
  while (offset + 8 <= emfBuf.length) {
    const type = emfBuf.readUInt32LE(offset);
    const size = emfBuf.readUInt32LE(offset + 4);
    if (size < 8 || offset + size > emfBuf.length) break;

    // EMR_STRETCHDIBITS (81)
    if (type === 81 && size >= 80) {
      const offBmiSrc = emfBuf.readUInt32LE(offset + 48);
      const cbBmiSrc = emfBuf.readUInt32LE(offset + 52);
      const offBitsSrc = emfBuf.readUInt32LE(offset + 56);
      const cbBitsSrc = emfBuf.readUInt32LE(offset + 60);
      if (
        cbBmiSrc >= 40 &&
        cbBitsSrc > 0 &&
        offBmiSrc + cbBmiSrc <= size &&
        offBitsSrc + cbBitsSrc <= size
      ) {
        const bmi = emfBuf.subarray(
          offset + offBmiSrc,
          offset + offBmiSrc + cbBmiSrc
        );
        const bits = emfBuf.subarray(
          offset + offBitsSrc,
          offset + offBitsSrc + cbBitsSrc
        );
        const png = dibToPng(bmi, bits);
        if (png) return png;
      }
    }

    // EMR_BITBLT (76)
    if (type === 76 && size >= 100) {
      const offBmiSrc = emfBuf.readUInt32LE(offset + 84);
      const cbBmiSrc = emfBuf.readUInt32LE(offset + 88);
      const offBitsSrc = emfBuf.readUInt32LE(offset + 92);
      const cbBitsSrc = emfBuf.readUInt32LE(offset + 96);
      if (
        cbBmiSrc >= 40 &&
        cbBitsSrc > 0 &&
        offBmiSrc + cbBmiSrc <= size &&
        offBitsSrc + cbBitsSrc <= size
      ) {
        const bmi = emfBuf.subarray(
          offset + offBmiSrc,
          offset + offBmiSrc + cbBmiSrc
        );
        const bits = emfBuf.subarray(
          offset + offBitsSrc,
          offset + offBitsSrc + cbBitsSrc
        );
        const png = dibToPng(bmi, bits);
        if (png) return png;
      }
    }

    offset += size;
    if (type === 14) break; // EMR_EOF
  }

  return null;
}
