#!/usr/bin/env python3
"""
Prompt -> Composite Image -> Segmented Layer Exporter

Generates a composite editorial/poster image from a text prompt and segments it
into separate full-canvas PNG layers:
  - composite.png          (original generated artwork)
  - layer_0_background.png (inpainted background with subjects & text removed)
  - layer_1_subject.png    (transparent RGBA main subject cutout)
  - layer_2_foreground.png (transparent RGBA foreground framing / bokeh elements)
  - layer_3_text.png       (transparent RGBA text & subtext overlay layer)
  - manifest.json          (layer metadata, dimensions, and recommended Z-depths)

Default pipeline uses the Gemini API (`google-genai` SDK, `v1beta`) with
`gemini-nano-banana-3` native raster layer decomposition.

Optional `--local-segment` flag switches the segmentation stage to an offline
computer-vision pipeline powered by Pillow, OpenCV, rembg, and pytesseract.

Usage:
  export GEMINI_API_KEY="your-api-key"
  python scripts/generate_and_segment_layers.py \\
    --prompt "Minimalist poster of a red bicycle on a misty hill at sunrise with headline 'RIDE SLOW'" \\
    --aspect-ratio 3:4 \\
    --output-dir ./output_layers
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
from pathlib import Path
from typing import Any


DEFAULT_MODEL = "gemini-nano-banana-3"
VALID_ASPECT_RATIOS = ("1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate a composite image from a prompt and export separate background, subject, foreground, and text layers."
    )
    parser.add_argument(
        "--prompt",
        required=True,
        help="Text prompt describing the composite poster or hero image to generate.",
    )
    parser.add_argument(
        "--aspect-ratio",
        default="3:4",
        choices=VALID_ASPECT_RATIOS,
        help="Aspect ratio for the composite and all exported layers (default: 3:4).",
    )
    parser.add_argument(
        "--output-dir",
        default="./output_layers",
        help="Directory where composite.png, layer PNGs, and manifest.json are written.",
    )
    parser.add_argument(
        "--model",
        default=DEFAULT_MODEL,
        help=f"Gemini image model ID (default: {DEFAULT_MODEL}).",
    )
    parser.add_argument(
        "--input-image",
        default=None,
        help="Optional existing image path to segment directly instead of generating a new composite.",
    )
    parser.add_argument(
        "--local-segment",
        action="store_true",
        help="Use offline rembg/OpenCV/pytesseract segmentation instead of Gemini native layer decomposition.",
    )
    parser.add_argument(
        "--text-hint",
        default="",
        help="Optional headline/subtext description to help isolate typography cleanly.",
    )
    return parser.parse_args()


def _extract_image_blocks(interaction: Any) -> list[tuple[bytes, str]]:
    """Collect every image output block across interaction steps."""
    results: list[tuple[bytes, str]] = []
    steps = getattr(interaction, "steps", None) or []
    for step in steps:
        if getattr(step, "type", None) != "model_output":
            continue
        outputs = getattr(step, "outputs", None) or getattr(step, "content", None) or []
        for item in outputs:
            item_type = getattr(item, "type", None)
            if item_type != "image":
                continue
            raw_data = getattr(item, "data", None)
            mime_type = getattr(item, "mime_type", None) or "image/png"
            if not raw_data:
                continue
            if isinstance(raw_data, str):
                image_bytes = base64.b64decode(raw_data)
            else:
                image_bytes = bytes(raw_data)
            results.append((image_bytes, mime_type))
    return results


def _build_client(api_key: str) -> Any:
    try:
        from google import genai
    except ImportError as exc:
        raise SystemExit(
            "Missing dependency: install google-genai (`pip install -r scripts/requirements.txt`)."
        ) from exc

    return genai.Client(
        api_key=api_key,
        http_options={
            "api_version": "v1beta",
            "timeout": 300_000,
            "headers": {"User-Agent": "layerform-python-script"},
        },
    )


def generate_composite(client: Any, prompt: str, aspect_ratio: str, model: str) -> bytes:
    """Generate the initial composite image from the user's prompt."""
    composite_prompt = (
        f"Create a cohesive, print-ready editorial composition with clear depth separation "
        f"between background scenery, a distinct hero subject, subtle foreground framing elements, "
        f"and crisp typography. Subject & direction: {prompt}"
    )

    interaction = client.interactions.create(
        model=model,
        input=composite_prompt,
        generation_config={"thinking_level": "medium"},
        response_format={
            "type": "image",
            "mime_type": "image/png",
            "aspect_ratio": aspect_ratio,
        },
    )

    blocks = _extract_image_blocks(interaction)
    if not blocks:
        raise RuntimeError("Composite generation returned no image output blocks.")
    return blocks[0][0]


def decompose_with_gemini(
    client: Any,
    composite_bytes: bytes,
    aspect_ratio: str,
    model: str,
    text_hint: str,
) -> list[dict[str, Any]]:
    """Use native raster layer decomposition to split composite into RGBA layers."""
    encoded = base64.b64encode(composite_bytes).decode("ascii")
    text_clause = f" including text elements ({text_hint})" if text_hint else ""

    decomposition_prompt = (
        "Decompose this image into 4 aligned full-canvas PNG layers at original coordinates and scale. "
        "Keep every layer the exact same canvas size with no cropping, no re-centering, and no extra objects:\n"
        "Layer 0 (background): Complete, seamlessly inpainted background scene with the main subject, "
        "foreground elements, and all text removed.\n"
        "Layer 1 (subject): Main hero subject(s) isolated cleanly on a transparent background.\n"
        "Layer 2 (foreground): Foreground framing objects, blurred foliage/bokeh, or edge overlays on a "
        "transparent background.\n"
        f"Layer 3 (text): Typography, headlines, subtext, signatures, and micro-labels{text_clause} isolated "
        "cleanly on a transparent background."
    )

    interaction = client.interactions.create(
        model=model,
        input=[
            {"type": "image", "data": encoded, "mime_type": "image/png"},
            {"type": "text", "text": decomposition_prompt},
        ],
        generation_config={"thinking_level": "high"},
        response_format={
            "type": "image",
            "mime_type": "image/png",
            "aspect_ratio": aspect_ratio,
        },
    )

    blocks = _extract_image_blocks(interaction)
    if not blocks:
        raise RuntimeError("Layer decomposition returned no PNG layers.")

    layer_names = [
        ("layer_0_background.png", "background", "Background", -120, 0.25),
        ("layer_1_subject.png", "subject", "Hero Subject", 40, 0.85),
        ("layer_2_foreground.png", "foreground", "Foreground", 120, 1.35),
        ("layer_3_text.png", "text", "Text & Subtext", 180, 1.1),
    ]

    exported: list[dict[str, Any]] = []
    for idx, (img_bytes, _mime) in enumerate(blocks):
        if idx < len(layer_names):
            filename, role, label, z_depth, speed = layer_names[idx]
        else:
            filename = f"layer_{idx}_extra.png"
            role = "extra"
            label = f"Layer {idx}"
            z_depth = 180 + (idx - 3) * 30
            speed = 1.0
        exported.append(
            {
                "index": idx,
                "filename": filename,
                "role": role,
                "label": label,
                "zDepth": z_depth,
                "parallaxSpeed": speed,
                "bytes": img_bytes,
            }
        )
    return exported


def segment_locally(composite_path: Path) -> list[dict[str, Any]]:
    """
    Offline computer-vision segmentation fallback using Pillow, OpenCV, rembg,
    and pytesseract.
    """
    try:
        import cv2
        import numpy as np
        from PIL import Image
    except ImportError as exc:
        raise SystemExit(
            "Local segmentation requires opencv-python, numpy, and Pillow "
            "(`pip install -r scripts/requirements.txt`)."
        ) from exc

    bgr = cv2.imread(str(composite_path), cv2.IMREAD_COLOR)
    if bgr is None:
        raise RuntimeError(f"Could not read composite image: {composite_path}")
    h, w = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    pil_src = Image.fromarray(rgb)

    # 1) Subject mask via rembg (falls back to GrabCut if rembg is unavailable)
    try:
        from rembg import remove

        rgba_subject_pil = remove(pil_src).convert("RGBA")
        subject_rgba = np.array(rgba_subject_pil)
        subject_mask = (subject_rgba[:, :, 3] > 120).astype(np.uint8) * 255
    except Exception:
        mask = np.zeros((h, w), np.uint8)
        bg_model = np.zeros((1, 65), np.float64)
        fg_model = np.zeros((1, 65), np.float64)
        rect = (int(w * 0.12), int(h * 0.12), int(w * 0.76), int(h * 0.76))
        cv2.grabCut(bgr, mask, rect, bg_model, fg_model, 5, cv2.GC_INIT_WITH_RECT)
        subject_mask = np.where((mask == 2) | (mask == 0), 0, 255).astype(np.uint8)
        subject_rgba = np.dstack([rgb, subject_mask])

    # 2) Text region mask via pytesseract bounding boxes (optional)
    text_mask = np.zeros((h, w), dtype=np.uint8)
    try:
        import pytesseract

        data = pytesseract.image_to_data(pil_src, output_type=pytesseract.Output.DICT)
        n_boxes = len(data["text"])
        for i in range(n_boxes):
            word = (data["text"][i] or "").strip()
            conf = float(data["conf"][i]) if str(data["conf"][i]) != "-1" else 0.0
            if word and conf >= 55:
                x, y, bw, bh = data["left"][i], data["top"][i], data["width"][i], data["height"][i]
                pad = 6
                x0, y0 = max(0, x - pad), max(0, y - pad)
                x1, y1 = min(w, x + bw + pad), min(h, y + bh + pad)
                cv2.rectangle(text_mask, (x0, y0), (x1, y1), 255, thickness=-1)
    except Exception:
        pass

    # Refine text pixels inside boxes using high local contrast against box median
    if np.any(text_mask):
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        adaptive = cv2.adaptiveThreshold(
            gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 10
        )
        refined_text = cv2.bitwise_and(adaptive, text_mask)
        text_mask = cv2.dilate(refined_text, np.ones((2, 2), np.uint8), iterations=1)
    text_rgba = np.dstack([rgb, text_mask])

    # 3) Foreground heuristic: soft edge-band elements (bottom 22% / outer edges)
    fg_mask = np.zeros((h, w), dtype=np.uint8)
    grad_y = np.linspace(0, 1, h).reshape(h, 1)
    bottom_band = (grad_y > 0.78).astype(np.uint8) * 255
    edges = cv2.Canny(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY), 60, 160)
    blur_weight = cv2.GaussianBlur(subject_mask, (51, 51), 0)
    edge_near_border = np.zeros((h, w), dtype=np.uint8)
    border = int(min(h, w) * 0.14)
    edge_near_border[:border, :] = 255
    edge_near_border[-border:, :] = 255
    edge_near_border[:, :border] = 255
    edge_near_border[:, -border:] = 255
    fg_mask = cv2.bitwise_and(
        cv2.bitwise_or(bottom_band, edge_near_border),
        cv2.bitwise_and(cv2.bitwise_or(edges, blur_weight), cv2.bitwise_not(text_mask)),
    )
    fg_mask = cv2.GaussianBlur(fg_mask, (11, 11), 0)
    fg_rgba = np.dstack([rgb, fg_mask])

    # 4) Inpaint background by removing subject + text masks
    remove_mask = cv2.dilate(
        cv2.bitwise_or(subject_mask, text_mask),
        np.ones((9, 9), np.uint8),
        iterations=2,
    )
    bg_inpainted_bgr = cv2.inpaint(bgr, remove_mask, inpaintRadius=7, flags=cv2.INPAINT_TELEA)
    bg_rgba = np.dstack([cv2.cvtColor(bg_inpainted_bgr, cv2.COLOR_BGR2RGB), np.full((h, w), 255, np.uint8)])

    def _to_png_bytes(arr: np.ndarray) -> bytes:
        ok, buf = cv2.imencode(".png", cv2.cvtColor(arr, cv2.COLOR_RGBA2BGRA))
        if not ok:
            raise RuntimeError("Failed to encode PNG layer.")
        return buf.tobytes()

    return [
        {
            "index": 0,
            "filename": "layer_0_background.png",
            "role": "background",
            "label": "Background",
            "zDepth": -120,
            "parallaxSpeed": 0.25,
            "bytes": _to_png_bytes(bg_rgba),
        },
        {
            "index": 1,
            "filename": "layer_1_subject.png",
            "role": "subject",
            "label": "Hero Subject",
            "zDepth": 40,
            "parallaxSpeed": 0.85,
            "bytes": _to_png_bytes(subject_rgba),
        },
        {
            "index": 2,
            "filename": "layer_2_foreground.png",
            "role": "foreground",
            "label": "Foreground",
            "zDepth": 120,
            "parallaxSpeed": 1.35,
            "bytes": _to_png_bytes(fg_rgba),
        },
        {
            "index": 3,
            "filename": "layer_3_text.png",
            "role": "text",
            "label": "Text & Subtext",
            "zDepth": 180,
            "parallaxSpeed": 1.1,
            "bytes": _to_png_bytes(text_rgba),
        },
    ]


def main() -> int:
    args = parse_args()
    out_dir = Path(args.output_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    composite_path = out_dir / "composite.png"

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    client = None

    if args.input_image:
        src_path = Path(args.input_image).resolve()
        if not src_path.exists():
            print(f"Error: input image not found: {src_path}", file=sys.stderr)
            return 1
        composite_bytes = src_path.read_bytes()
        composite_path.write_bytes(composite_bytes)
        print(f"Loaded input image -> {composite_path}")
    else:
        if not api_key:
            print(
                "Error: GEMINI_API_KEY environment variable is required to generate the composite image.",
                file=sys.stderr,
            )
            return 1
        client = _build_client(api_key)
        print(f"Generating composite ({args.aspect_ratio}) with {args.model}...")
        composite_bytes = generate_composite(client, args.prompt, args.aspect_ratio, args.model)
        composite_path.write_bytes(composite_bytes)
        print(f"Saved composite -> {composite_path}")

    if args.local_segment:
        print("Segmenting layers locally (rembg / OpenCV / pytesseract)...")
        layers = segment_locally(composite_path)
        mode = "local-cv"
    else:
        if client is None:
            if not api_key:
                print(
                    "Error: GEMINI_API_KEY is required unless --local-segment is passed.",
                    file=sys.stderr,
                )
                return 1
            client = _build_client(api_key)
        print(f"Decomposing composite into aligned RGBA layers with {args.model}...")
        layers = decompose_with_gemini(
            client, composite_bytes, args.aspect_ratio, args.model, args.text_hint
        )
        mode = "gemini-native-decomposition"

    manifest_layers: list[dict[str, Any]] = []
    for layer in layers:
        layer_path = out_dir / layer["filename"]
        layer_path.write_bytes(layer["bytes"])
        print(f"  Exported {layer['role']:10s} -> {layer_path.name} ({len(layer['bytes']):,} bytes)")
        manifest_layers.append(
            {
                "index": layer["index"],
                "filename": layer["filename"],
                "role": layer["role"],
                "label": layer["label"],
                "zDepth": layer["zDepth"],
                "parallaxSpeed": layer["parallaxSpeed"],
            }
        )

    manifest = {
        "prompt": args.prompt,
        "aspectRatio": args.aspect_ratio,
        "model": args.model,
        "segmentationMode": mode,
        "composite": composite_path.name,
        "layers": manifest_layers,
    }
    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Wrote manifest -> {manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
