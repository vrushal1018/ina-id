import fs from "node:fs";
import path from "node:path";

interface PbField {
  fieldNum: number;
  wireType: number;
  val?: number;
  bytes?: Buffer;
}

interface FsrcnnWeights {
  f1: Float32Array;
  b1: Float32Array;
  alpha1: Float32Array;
  f2: Float32Array;
  b2: Float32Array;
  alpha2: Float32Array;
  f3: Float32Array;
  b3: Float32Array;
  alpha3: Float32Array;
  f4: Float32Array;
  b4: Float32Array;
  alpha4: Float32Array;
  f5: Float32Array;
  b5: Float32Array;
  alpha5: Float32Array;
  f6: Float32Array;
  b6: Float32Array;
  alpha6: Float32Array;
  f7: Float32Array;
  b7: Float32Array;
  alpha7: Float32Array;
  f8: Float32Array;
  b8: Float32Array;
}

let cachedWeights: FsrcnnWeights | null = null;
let attemptedLoad = false;

function readVarint(b: Buffer, pos: number): [number, number] {
  let res = 0;
  let shift = 0;
  while (pos < b.length) {
    const byte = b[pos++];
    res |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return [res >>> 0, pos];
    shift += 7;
  }
  return [res >>> 0, pos];
}

function parseFields(b: Buffer, start = 0, end = b.length): PbField[] {
  const fields: PbField[] = [];
  let pos = start;
  while (pos < end) {
    const [tag, p1] = readVarint(b, pos);
    pos = p1;
    const fieldNum = tag >>> 3;
    const wireType = tag & 7;
    if (wireType === 0) {
      const [val, p2] = readVarint(b, pos);
      pos = p2;
      fields.push({ fieldNum, wireType, val });
    } else if (wireType === 2) {
      const [len, p2] = readVarint(b, pos);
      pos = p2;
      fields.push({ fieldNum, wireType, bytes: b.subarray(pos, pos + len) });
      pos += len;
    } else if (wireType === 5) {
      fields.push({ fieldNum, wireType, bytes: b.subarray(pos, pos + 4) });
      pos += 4;
    } else if (wireType === 1) {
      fields.push({ fieldNum, wireType, bytes: b.subarray(pos, pos + 8) });
      pos += 8;
    } else {
      break;
    }
  }
  return fields;
}

function loadFsrcnnWeights(): FsrcnnWeights | null {
  if (attemptedLoad) return cachedWeights;
  attemptedLoad = true;

  const modelPath = path.join(process.cwd(), "FSRCNN_x3.pb");
  if (!fs.existsSync(modelPath)) return null;

  try {
    const buf = fs.readFileSync(modelPath);
    const graphFields = parseFields(buf);
    const tensors = new Map<string, Float32Array>();

    for (const nodeField of graphFields) {
      if (nodeField.fieldNum !== 1 || !nodeField.bytes) continue;
      const nf = parseFields(nodeField.bytes);
      const name = nf.find((f) => f.fieldNum === 1)?.bytes?.toString("utf8");
      const op = nf.find((f) => f.fieldNum === 2)?.bytes?.toString("utf8");
      if (!name || op !== "Const") continue;

      for (const attr of nf) {
        if (attr.fieldNum !== 5 || !attr.bytes) continue;
        const af = parseFields(attr.bytes);
        const key = af.find((f) => f.fieldNum === 1)?.bytes?.toString("utf8");
        if (key !== "value") continue;
        const attrValBytes = af.find((f) => f.fieldNum === 2)?.bytes;
        if (!attrValBytes) continue;
        const av = parseFields(attrValBytes);
        const tensorBytes = av.find((f) => f.fieldNum === 8)?.bytes;
        if (!tensorBytes) continue;
        const tf = parseFields(tensorBytes);
        const content = tf.find((f) => f.fieldNum === 4)?.bytes;
        if (content && content.length > 0) {
          const arr = new Float32Array(content.length / 4);
          for (let i = 0; i < arr.length; i++) {
            arr[i] = content.readFloatLE(i * 4);
          }
          tensors.set(name, arr);
        } else {
          // Handle packed or single float_val (field 5)
          const floatFields = tf.filter((f) => f.fieldNum === 5 && f.bytes);
          if (floatFields.length > 0) {
            const arr = new Float32Array(floatFields.length);
            for (let i = 0; i < floatFields.length; i++) {
              arr[i] = floatFields[i].bytes!.readFloatLE(0);
            }
            tensors.set(name, arr);
          }
        }
      }
    }

    const req = (k: string): Float32Array => {
      const t = tensors.get(k);
      if (!t) throw new Error(`Missing tensor ${k}`);
      return t;
    };

    cachedWeights = {
      f1: req("f1"),
      b1: req("b1"),
      alpha1: req("alpha1"),
      f2: req("f2"),
      b2: req("b2"),
      alpha2: req("alpha2"),
      f3: req("f3"),
      b3: req("b3"),
      alpha3: req("alpha3"),
      f4: req("f4"),
      b4: req("b4"),
      alpha4: req("alpha4"),
      f5: req("f5"),
      b5: req("b5"),
      alpha5: req("alpha5"),
      f6: req("f6"),
      b6: req("b6"),
      alpha6: req("alpha6"),
      f7: req("f7"),
      b7: req("b7"),
      alpha7: req("alpha7"),
      f8: req("f8"),
      b8: tensors.get("b8") ?? new Float32Array([0]),
    };
    return cachedWeights;
  } catch {
    return null;
  }
}

function conv2dSame(
  input: Float32Array,
  w: number,
  h: number,
  inC: number,
  kernel: Float32Array,
  kSize: number,
  outC: number,
  bias: Float32Array,
  alpha?: Float32Array
): Float32Array {
  const out = new Float32Array(w * h * outC);
  const pad = Math.floor(kSize / 2);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const outBase = (y * w + x) * outC;
      for (let oc = 0; oc < outC; oc++) {
        let sum = bias[oc];
        for (let ky = 0; ky < kSize; ky++) {
          const iy = y + ky - pad;
          if (iy < 0 || iy >= h) continue;
          for (let kx = 0; kx < kSize; kx++) {
            const ix = x + kx - pad;
            if (ix < 0 || ix >= w) continue;
            const inBase = (iy * w + ix) * inC;
            const kBase = ((ky * kSize + kx) * inC) * outC + oc;
            for (let ic = 0; ic < inC; ic++) {
              sum += input[inBase + ic] * kernel[kBase + ic * outC];
            }
          }
        }
        if (alpha) {
          out[outBase + oc] = sum >= 0 ? sum : alpha[oc] * sum;
        } else {
          out[outBase + oc] = sum;
        }
      }
    }
  }
  return out;
}

function conv1x1(
  input: Float32Array,
  w: number,
  h: number,
  inC: number,
  kernel: Float32Array,
  outC: number,
  bias?: Float32Array,
  alpha?: Float32Array
): Float32Array {
  const pixels = w * h;
  const out = new Float32Array(pixels * outC);
  for (let p = 0; p < pixels; p++) {
    const inBase = p * inC;
    const outBase = p * outC;
    for (let oc = 0; oc < outC; oc++) {
      let sum = bias ? bias[oc] : 0;
      for (let ic = 0; ic < inC; ic++) {
        sum += input[inBase + ic] * kernel[ic * outC + oc];
      }
      if (alpha) {
        out[outBase + oc] = sum >= 0 ? sum : alpha[oc] * sum;
      } else {
        out[outBase + oc] = sum;
      }
    }
  }
  return out;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function catmullRom(t: number): number {
  const x = Math.abs(t);
  if (x <= 1) return 1.5 * x * x * x - 2.5 * x * x + 1;
  if (x < 2) return -0.5 * x * x * x + 2.5 * x * x - 4 * x + 2;
  return 0;
}

function sampleBicubicChannel(
  ch: Float32Array,
  w: number,
  h: number,
  sx: number,
  sy: number
): number {
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  let sum = 0;
  for (let m = -1; m <= 2; m++) {
    const wy = catmullRom(m - fy);
    const yy = Math.min(h - 1, Math.max(0, y0 + m));
    for (let n = -1; n <= 2; n++) {
      const wx = catmullRom(n - fx);
      const xx = Math.min(w - 1, Math.max(0, x0 + n));
      sum += ch[yy * w + xx] * wx * wy;
    }
  }
  return sum;
}

/**
 * Upscales an RGBA image by 3x using the FSRCNN_x3.pb neural network on luminance (Y),
 * and Catmull-Rom bicubic interpolation on chroma (Cb, Cr).
 * Returns null if FSRCNN_x3.pb is unavailable.
 */
export function upscaleRgbaWithFsrcnnX3(
  width: number,
  height: number,
  rgba: Buffer
): { width: number; height: number; rgba: Buffer } | null {
  const weights = loadFsrcnnWeights();
  if (!weights) return null;

  const pixels = width * height;
  const yCh = new Float32Array(pixels);
  const cbCh = new Float32Array(pixels);
  const crCh = new Float32Array(pixels);

  for (let i = 0; i < pixels; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    yCh[i] = y / 255;
    cbCh[i] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    crCh[i] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  }

  let x = conv2dSame(yCh, width, height, 1, weights.f1, 5, 56, weights.b1, weights.alpha1);
  x = conv1x1(x, width, height, 56, weights.f2, 12, weights.b2, weights.alpha2);
  x = conv2dSame(x, width, height, 12, weights.f3, 3, 12, weights.b3, weights.alpha3);
  x = conv2dSame(x, width, height, 12, weights.f4, 3, 12, weights.b4, weights.alpha4);
  x = conv2dSame(x, width, height, 12, weights.f5, 3, 12, weights.b5, weights.alpha5);
  x = conv2dSame(x, width, height, 12, weights.f6, 3, 12, weights.b6, weights.alpha6);
  x = conv1x1(x, width, height, 12, weights.f7, 56, weights.b7, weights.alpha7);
  const conv8 = conv1x1(x, width, height, 56, weights.f8, 9);

  // DepthToSpace (block_size = 3) + b8[0]
  const outW = width * 3;
  const outH = height * 3;
  const outRgba = Buffer.alloc(outW * outH * 4);
  const b8 = weights.b8[0] ?? 0;

  for (let sy = 0; sy < outH; sy++) {
    const iy = Math.floor(sy / 3);
    const dy = sy % 3;
    const srcCy = ((sy + 0.5) / 3) - 0.5;
    for (let sx = 0; sx < outW; sx++) {
      const ix = Math.floor(sx / 3);
      const dx = sx % 3;
      const cIdx = dy * 3 + dx;
      const yNorm = conv8[(iy * width + ix) * 9 + cIdx] + b8;
      const yVal = Math.max(0, Math.min(255, yNorm * 255));

      const srcCx = ((sx + 0.5) / 3) - 0.5;
      const cb = sampleBicubicChannel(cbCh, width, height, srcCx, srcCy);
      const cr = sampleBicubicChannel(crCh, width, height, srcCx, srcCy);

      const r = yVal + 1.402 * (cr - 128);
      const g = yVal - 0.344136 * (cb - 128) - 0.714136 * (cr - 128);
      const b = yVal + 1.772 * (cb - 128);

      const dst = (sy * outW + sx) * 4;
      outRgba[dst] = clampByte(r);
      outRgba[dst + 1] = clampByte(g);
      outRgba[dst + 2] = clampByte(b);
      outRgba[dst + 3] = 255;
    }
  }

  return { width: outW, height: outH, rgba: outRgba };
}
