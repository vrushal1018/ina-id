import os
from typing import Any
import cv2
import pandas as pd
from cv2 import dnn_superres


class HDImageProcessor:
    def __init__(self, model_path: str = "FSRCNN_x3.pb", scale: int = 3):
        if not os.path.exists(model_path):
            raise FileNotFoundError(f"Model file not found at: {model_path}")

        self.sr: Any = getattr(dnn_superres, "DnnSuperResImpl_create")()
        self.sr.readModel(model_path)
        self.sr.setModel("fsrcnn", scale)

    def enhance_and_resize(
        self,
        input_path: str,
        output_path: str,
        target_size: tuple[int, int] = (1920, 1080),
    ) -> bool:
        img = cv2.imread(input_path)
        if img is None:
            return False

        target_w, target_h = target_size
        h, w = img.shape[:2]

        if w < target_w or h < target_h:
            img = self.sr.upsample(img)

        final_hd = cv2.resize(img, (target_w, target_h), interpolation=cv2.INTER_AREA)

        out_dir = os.path.dirname(output_path)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
        return cv2.imwrite(output_path, final_hd)


def process_excel_batch(
    excel_path: str,
    column_name: str = "image_path",
    output_dir: str = "output_hd",
):
    processor = HDImageProcessor(model_path="FSRCNN_x3.pb", scale=3)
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
    process_excel_batch(
        excel_path="images_list.xlsx",
        column_name="image_path",
        output_dir="output_hd",
    )

