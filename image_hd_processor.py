import argparse
import glob
import io
import json
import math
import os
import sys
from typing import Any

import cv2
import mediapipe as mp
import numpy as np
import pandas as pd
from cv2 import dnn_superres
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision
from PIL import Image
from rembg import new_session, remove


class IDPhotoProcessor:
    """3-stage ID photo pipeline:
    1. Background removal: rembg (u2net_human_seg) -> pure white (255, 255, 255)
    2. Face alignment & auto-crop: mediapipe FaceDetector -> straighten tilt & uniform head/shoulders crop
    3. HD upscaling & resizing: OpenCV FSRCNN_x3.pb -> 3x super-res + INTER_AREA to target size
    """

    def __init__(
        self,
        fsrcnn_model_path: str = "FSRCNN_x3.pb",
        face_model_path: str = "blaze_face_short_range.tflite",
        scale: int = 3,
    ):
        base_dir = os.path.dirname(os.path.abspath(__file__))
        if not os.path.isabs(fsrcnn_model_path):
            fsrcnn_model_path = os.path.join(base_dir, fsrcnn_model_path)
        if not os.path.isabs(face_model_path):
            face_model_path = os.path.join(base_dir, face_model_path)

        if not os.path.exists(fsrcnn_model_path):
            raise FileNotFoundError(f"FSRCNN model not found at: {fsrcnn_model_path}")
        if not os.path.exists(face_model_path):
            raise FileNotFoundError(f"MediaPipe face model not found at: {face_model_path}")

        # 1. rembg human segmentation session
        self.rembg_session = new_session("u2net_human_seg")

        # 2. MediaPipe FaceDetector
        base_options = mp_python.BaseOptions(model_asset_path=face_model_path)
        options = mp_vision.FaceDetectorOptions(
            base_options=base_options,
            min_detection_confidence=0.45,
        )
        self.face_detector = mp_vision.FaceDetector.create_from_options(options)

        # 3. OpenCV FSRCNN super-resolution
        self.sr: Any = getattr(dnn_superres, "DnnSuperResImpl_create")()
        self.sr.readModel(fsrcnn_model_path)
        self.sr.setModel("fsrcnn", scale)

    def _clean_residual_bg_edges(
        self,
        composited_bgr: np.ndarray,
        orig_bgr: np.ndarray,
        alpha: np.ndarray,
    ) -> np.ndarray:
        """Removes leftover vivid colored background patches (e.g. half-removed red/blue)
        that rembg missed near the outer edges, using the median color of already-removed bg pixels."""
        removed_mask = alpha < 40
        if int(np.sum(removed_mask)) < 100:
            return composited_bgr

        bg_samples = orig_bgr[removed_mask]
        bg_med = np.median(bg_samples, axis=0).astype(np.float32)

        # Check saturation of the removed background in HSV
        bg_hsv = cv2.cvtColor(np.uint8([[bg_med]]), cv2.COLOR_BGR2HSV)[0, 0]
        if int(bg_hsv[1]) < 80:
            return composited_bgr

        # Compute color distance from removed background color and pixel saturation
        diff = orig_bgr.astype(np.float32) - bg_med
        dist = np.sqrt(np.sum(diff * diff, axis=2))
        hsv = cv2.cvtColor(orig_bgr, cv2.COLOR_BGR2HSV)
        sat = hsv[:, :, 1]

        # Candidate pixels: still opaque, strongly saturated like the removed bg, close in color
        candidates = (alpha >= 128) & (sat >= 90) & (dist <= 60.0)
        if not np.any(candidates):
            return composited_bgr

        # Only remove candidate components connected to the outer top/left/right border
        h, w = candidates.shape
        num_labels, labels = cv2.connectedComponents(candidates.astype(np.uint8))
        if num_labels <= 1:
            return composited_bgr

        border_labels = set()
        border_labels.update(np.unique(labels[0, :]).tolist())
        border_labels.update(np.unique(labels[: int(h * 0.8), 0]).tolist())
        border_labels.update(np.unique(labels[: int(h * 0.8), w - 1]).tolist())
        border_labels.discard(0)

        if not border_labels:
            return composited_bgr

        residual_mask = np.isin(labels, list(border_labels))
        out = composited_bgr.copy()
        out[residual_mask] = (255, 255, 255)
        return out

    def _remove_bg_to_white(self, bgr: np.ndarray) -> np.ndarray:
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        pil_in = Image.fromarray(rgb)
        out_data = remove(
            pil_in,
            session=self.rembg_session,
            post_process_mask=True,
        )
        if isinstance(out_data, Image.Image):
            pil_rgba = out_data.convert("RGBA")
        elif isinstance(out_data, np.ndarray):
            pil_rgba = Image.fromarray(out_data).convert("RGBA")
        else:
            pil_rgba = Image.open(io.BytesIO(out_data)).convert("RGBA")

        # Safety guard: if rembg accidentally wipes out the person (low foreground ratio),
        # keep the original image untouched instead of turning the portrait white.
        alpha = np.array(pil_rgba)[:, :, 3]
        fg_ratio = float(np.mean(alpha > 128))
        if fg_ratio < 0.22 or fg_ratio > 0.96:
            return bgr

        white_bg = Image.new("RGBA", pil_rgba.size, (255, 255, 255, 255))
        composited = Image.alpha_composite(white_bg, pil_rgba).convert("RGB")
        composited_bgr = cv2.cvtColor(np.array(composited), cv2.COLOR_RGB2BGR)
        return self._clean_residual_bg_edges(composited_bgr, bgr, alpha)

    def _align_and_crop_face(
        self, bgr: np.ndarray, target_aspect: float = 400 / 500
    ) -> np.ndarray:
        h, w = bgr.shape[:2]
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self.face_detector.detect(mp_image)

        if not result.detections:
            return bgr

        # Pick largest / highest-confidence detection
        det = max(
            result.detections,
            key=lambda d: d.bounding_box.width * d.bounding_box.height,
        )
        bbox = det.bounding_box
        kps = det.keypoints

        eye_cx = bbox.origin_x + bbox.width * 0.5
        eye_cy = bbox.origin_y + bbox.height * 0.38

        # Auto-rotate using right & left eye keypoints if tilt is noticeable
        if kps and len(kps) >= 2:
            rx, ry = kps[0].x * w, kps[0].y * h
            lx, ly = kps[1].x * w, kps[1].y * h
            dx = lx - rx
            dy = ly - ry
            if abs(dx) > 4:
                angle = math.degrees(math.atan2(dy, dx))
                # Normalize if keypoints are ordered left-to-right vs right-to-left
                if angle > 90:
                    angle -= 180
                elif angle < -90:
                    angle += 180
                eye_cx = (rx + lx) / 2.0
                eye_cy = (ry + ly) / 2.0
                if 1.2 < abs(angle) < 22.0:
                    M = cv2.getRotationMatrix2D((eye_cx, eye_cy), angle, 1.0)
                    bgr = cv2.warpAffine(
                        bgr,
                        M,
                        (w, h),
                        flags=cv2.INTER_CUBIC,
                        borderMode=cv2.BORDER_CONSTANT,
                        borderValue=(255, 255, 255),
                    )

        # Uniform ID-card crop around head & shoulders
        face_h = max(float(bbox.height), float(bbox.width) * 1.1)
        crop_h = max(face_h * 2.15, h * 0.72)
        crop_w = crop_h * target_aspect

        # Place eye line at ~42% from top of crop box (leaves clean headroom for hair)
        x1 = round(eye_cx - crop_w / 2.0)
        y1 = round(eye_cy - crop_h * 0.42)
        x2 = round(x1 + crop_w)
        y2 = round(y1 + crop_h)

        # Pad with pure white if crop extends outside image bounds
        pad_left = max(0, -x1)
        pad_top = max(0, -y1)
        pad_right = max(0, x2 - w)
        pad_bottom = max(0, y2 - h)

        if pad_left or pad_top or pad_right or pad_bottom:
            bgr = cv2.copyMakeBorder(
                bgr,
                pad_top,
                pad_bottom,
                pad_left,
                pad_right,
                cv2.BORDER_CONSTANT,
                value=(255, 255, 255),
            )
            x1 += pad_left
            x2 += pad_left
            y1 += pad_top
            y2 += pad_top

        cropped = bgr[y1:y2, x1:x2]
        return cropped if cropped.size > 0 else bgr

    def _enhance_clarity(self, bgr: np.ndarray) -> np.ndarray:
        """Applies gentle luminance CLAHE + unsharp mask while keeping pure white backgrounds untouched."""
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)

        # Gentle local contrast enhancement on luminance
        clahe = cv2.createCLAHE(clipLimit=1.35, tileGridSize=(6, 6))
        l_clahe = clahe.apply(l_ch)
        l_blend = cv2.addWeighted(l_ch, 0.55, l_clahe, 0.45, 0)

        # Unsharp mask for crisp eyes, hair, and facial edges
        blur = cv2.GaussianBlur(l_blend, (0, 0), 1.1)
        l_sharp = cv2.addWeighted(l_blend, 1.55, blur, -0.55, 0)

        # Keep near-white background pixels pure white
        is_white = (bgr[:, :, 0] >= 248) & (bgr[:, :, 1] >= 248) & (bgr[:, :, 2] >= 248)
        out_lab = cv2.merge([l_sharp, a_ch, b_ch])
        out_bgr = cv2.cvtColor(out_lab, cv2.COLOR_LAB2BGR)
        out_bgr[is_white] = (255, 255, 255)
        return out_bgr

    def enhance_and_resize(
        self,
        input_path: str,
        output_path: str,
        target_size: tuple[int, int] = (400, 500),
    ) -> bool:
        img = cv2.imread(input_path)
        if img is None:
            return False

        # Stage 1: rembg u2net_human_seg -> pure white background (with white-bg skip & fg_ratio guard)
        img = self._remove_bg_to_white(img)

        # Stage 2: MediaPipe face alignment & uniform head/shoulders crop
        target_w, target_h = target_size
        img = self._align_and_crop_face(img, target_aspect=target_w / target_h)

        # Stage 3: FSRCNN 3x AI upscaling + proper interpolation (LANCZOS4 for upscale, AREA for downscale)
        h, w = img.shape[:2]
        if w < target_w or h < target_h:
            img = self.sr.upsample(img)

        cur_h, cur_w = img.shape[:2]
        interp = cv2.INTER_AREA if (cur_w > target_w or cur_h > target_h) else cv2.INTER_LANCZOS4
        final_hd = cv2.resize(img, (target_w, target_h), interpolation=interp)

        # Stage 4: Print clarity enhancement (CLAHE + unsharp mask)
        final_hd = self._enhance_clarity(final_hd)

        out_dir = os.path.dirname(output_path)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
        return cv2.imwrite(output_path, final_hd)


HDImageProcessor = IDPhotoProcessor


def process_directory_batch(
    input_dir: str,
    output_dir: str,
    target_size: tuple[int, int] = (400, 500),
    processor: IDPhotoProcessor | None = None,
) -> int:
    if processor is None:
        processor = IDPhotoProcessor()
    files = sorted(glob.glob(os.path.join(input_dir, "*")))
    ok_count = 0
    for src_path in files:
        if not os.path.isfile(src_path):
            continue
        name = os.path.splitext(os.path.basename(src_path))[0] + ".png"
        dest_path = os.path.join(output_dir, name)
        if processor.enhance_and_resize(src_path, dest_path, target_size=target_size):
            ok_count += 1
    return ok_count


def run_worker():
    processor = IDPhotoProcessor()
    sys.stdout.write(json.dumps({"ready": True}) + "\n")
    sys.stdout.flush()

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        req_id = ""
        try:
            req = json.loads(line)
            req_id = str(req.get("id", ""))
            batch_dir = str(req["batch_dir"])
            out_dir = str(req["out_dir"])
            w = int(req.get("width", 400))
            h = int(req.get("height", 500))
            count = process_directory_batch(
                batch_dir, out_dir, target_size=(w, h), processor=processor
            )
            sys.stdout.write(json.dumps({"id": req_id, "ok": True, "count": count}) + "\n")
        except Exception as exc:
            sys.stdout.write(
                json.dumps({"id": req_id, "ok": False, "error": str(exc)}) + "\n"
            )
        sys.stdout.flush()


def process_excel_batch(
    excel_path: str,
    column_name: str = "image_path",
    output_dir: str = "output_hd",
):
    processor = IDPhotoProcessor()
    df = pd.read_excel(excel_path)

    success_count = 0
    for _, row in df.iterrows():
        src_path = str(row[column_name]).strip()
        if not os.path.exists(src_path):
            print(f"Skipping missing file: {src_path}")
            continue

        filename = os.path.basename(src_path)
        dest_path = os.path.join(output_dir, filename)

        if processor.enhance_and_resize(src_path, dest_path):
            success_count += 1

    print(f"Completed: {success_count}/{len(df)} images converted to HD.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Ina TechFM ID Photo Processor")
    parser.add_argument("--worker", action="store_true", help="Run persistent stdin/stdout worker")
    parser.add_argument("--batch-dir", help="Input directory of extracted photos")
    parser.add_argument("--out-dir", help="Output directory for processed PNGs")
    parser.add_argument("--width", type=int, default=400)
    parser.add_argument("--height", type=int, default=500)
    args = parser.parse_args()

    if args.worker:
        run_worker()
    elif args.batch_dir and args.out_dir:
        count = process_directory_batch(
            args.batch_dir,
            args.out_dir,
            target_size=(args.width, args.height),
        )
        print(f"Completed: {count} photos processed.")
    else:
        process_excel_batch(
            excel_path="images_list.xlsx",
            column_name="image_path",
            output_dir="output_hd",
        )
