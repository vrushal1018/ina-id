import path from "node:path";
import { env } from "@/lib/env";
import { convertEmfToPng } from "@/lib/emf";

const PROMPT = `Restore and enhance this employee passport ID photo to crisp, high-definition studio portrait quality.
Requirements:
1. Strictly preserve the exact person's facial identity, face structure, eyes, nose, mouth, skin tone, hair, and clothing. Do not change who the person is.
2. Center the person's head and shoulders cleanly inside a vertical passport portrait frame (5:6 aspect ratio) with balanced headroom above the hair and shoulders visible at the bottom.
3. Remove any tilted scanner borders, creases, dust, blur, or compression artifacts.
4. Replace the background completely with a clean, uniform, solid pure white (#FFFFFF) studio background.
5. Improve focus, sharpness, and natural studio lighting so the portrait prints clearly on a physical ID card.`;

function mimeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

function extFromMime(mime: string): string {
  if (mime.includes("png")) return ".png";
  if (mime.includes("webp")) return ".webp";
  return ".jpg";
}

export async function enhancePhotoWithGemini(
  rawBuffer: Buffer,
  storageKey: string
): Promise<{ buffer: Buffer; ext: string }> {
  if (!env.GEMINI_API_KEY) {
    throw new Error(
      "GEMINI_API_KEY is not configured in environment variables."
    );
  }

  let inputBuffer = rawBuffer;
  let inputMime = mimeFromExt(storageKey);

  if (path.extname(storageKey).toLowerCase() === ".emf") {
    const png = convertEmfToPng(rawBuffer);
    if (!png) {
      throw new Error("Could not decode .emf photo before Gemini enhancement.");
    }
    inputBuffer = png;
    inputMime = "image/png";
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    env.GEMINI_IMAGE_MODEL
  )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            { text: PROMPT },
            {
              inlineData: {
                mimeType: inputMime,
                data: inputBuffer.toString("base64"),
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ["IMAGE"],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 220)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
        }>;
      };
    }>;
  };

  const parts = json.candidates?.[0]?.content?.parts || [];
  const imagePart = parts.find((p) => p.inlineData?.data);
  if (!imagePart?.inlineData?.data) {
    throw new Error("Gemini did not return an enhanced image.");
  }

  const outMime = imagePart.inlineData.mimeType || "image/png";
  const outBuf = Buffer.from(imagePart.inlineData.data, "base64");
  return {
    buffer: outBuf,
    ext: extFromMime(outMime),
  };
}
