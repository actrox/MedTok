import type { ImageMime, MaskRegion } from "./schema";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_EDGE = 4096;
export const MAX_MASK_COUNT = 30;
export const MIN_MASK_EDGE = 0.005;
export const MAX_MASK_HISTORY = 20;

export const ACCEPTED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";

export class ImageProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageProcessingError";
  }
}

export function isAcceptedImageMime(mime: string): mime is ImageMime {
  return (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(mime);
}

/** Validate a picked file before decoding; returns a readable reason or null. */
export function validateImageFile(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  const lowerName = file.name.toLowerCase();
  if (file.type === "image/svg+xml" || lowerName.endsWith(".svg")) {
    return "不支持 SVG 图片（可能包含脚本），请选择 PNG、JPEG 或 WebP。";
  }
  if (!isAcceptedImageMime(file.type)) {
    return "只支持 PNG、JPEG 或 WebP 图片。";
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return "图片文件为空，请重新选择。";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "图片超过 10 MB，请压缩后重新选择。";
  }
  return null;
}

interface DecodedImage {
  width: number;
  height: number;
  draw: (
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => void;
  close?: () => void;
}

async function decodeImage(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: "from-image",
    });
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (context, x, y, width, height) => {
        context.drawImage(bitmap, x, y, width, height);
      },
      close: () => bitmap.close(),
    };
  }

  // Fallback for older WebViews that lack createImageBitmap.
  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("decode"));
      element.src = url;
    });
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      draw: (context, x, y, width, height) => {
        context.drawImage(image, x, y, width, height);
      },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

export interface CompressedImage {
  blob: Blob;
  mime: ImageMime;
  width: number;
  height: number;
}

/**
 * Decode → scale to `maxEdge` → re-encode as WebP (JPEG fallback). Re-encoding
 * through a canvas removes EXIF/GPS metadata. SVG is rejected before this.
 */
export async function compressImage(
  file: Blob,
  options: { maxEdge: number; quality: number },
): Promise<CompressedImage> {
  const maxEdge = Math.max(512, Math.min(MAX_IMAGE_EDGE, Math.round(options.maxEdge)));
  const quality = Math.max(0.5, Math.min(0.95, options.quality));
  if (!isAcceptedImageMime(file.type)) {
    throw new ImageProcessingError(
      "只支持 PNG、JPEG 或 WebP 图片；不支持 SVG。",
    );
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageProcessingError("图片超过 10 MB，请压缩后重新选择。");
  }

  let decoded: DecodedImage;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new ImageProcessingError("图片无法解析，请更换 PNG、JPEG 或 WebP 文件。");
  }

  try {
    const { width: sourceWidth, height: sourceHeight } = decoded;
    if (
      !sourceWidth ||
      !sourceHeight ||
      sourceWidth > 20000 ||
      sourceHeight > 20000 ||
      sourceWidth * sourceHeight > 80_000_000
    ) {
      throw new ImageProcessingError("图片尺寸过大，请先缩小后再导入。");
    }
    const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new ImageProcessingError("当前浏览器无法处理图片（Canvas 不可用）。");
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    decoded.draw(context, 0, 0, width, height);

    let blob = await canvasToBlob(canvas, "image/webp", quality);
    let mime: ImageMime = "image/webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
      mime = "image/jpeg";
    }
    if (!blob) {
      throw new ImageProcessingError("图片压缩失败，请换一张图片重试。");
    }
    return { blob, mime, width, height };
  } finally {
    decoded.close?.();
  }
}

/* ------------------------------------------------------------------ */
/* Mask geometry                                                       */
/* ------------------------------------------------------------------ */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundMaskValue(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** Normalize a box dragged in any direction into a top-left + size box. */
export function normalizeBox(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { x: number; y: number; w: number; h: number } {
  const left = clamp(Math.min(x1, x2), 0, 1);
  const top = clamp(Math.min(y1, y2), 0, 1);
  const right = clamp(Math.max(x1, x2), 0, 1);
  const bottom = clamp(Math.max(y1, y2), 0, 1);
  return {
    x: roundMaskValue(left),
    y: roundMaskValue(top),
    w: roundMaskValue(right - left),
    h: roundMaskValue(bottom - top),
  };
}

/** Clamp a mask fully inside the image and enforce the minimum edge. */
export function clampMaskRegion(region: MaskRegion): MaskRegion {
  const w = clamp(region.w, MIN_MASK_EDGE, 1);
  const h = clamp(region.h, MIN_MASK_EDGE, 1);
  return {
    ...region,
    x: roundMaskValue(clamp(region.x, 0, Math.max(0, 1 - w))),
    y: roundMaskValue(clamp(region.y, 0, Math.max(0, 1 - h))),
    w: roundMaskValue(w),
    h: roundMaskValue(h),
  };
}

/** Move a mask by a normalized delta, keeping it inside the image. */
export function moveMask(
  region: MaskRegion,
  dx: number,
  dy: number,
): MaskRegion {
  return clampMaskRegion({ ...region, x: region.x + dx, y: region.y + dy });
}

/** Resize a mask from its bottom-right handle. */
export function resizeMask(
  region: MaskRegion,
  dw: number,
  dh: number,
): MaskRegion {
  const maxW = Math.max(MIN_MASK_EDGE, 1 - region.x);
  const maxH = Math.max(MIN_MASK_EDGE, 1 - region.y);
  return {
    ...region,
    w: roundMaskValue(clamp(region.w + dw, MIN_MASK_EDGE, maxW)),
    h: roundMaskValue(clamp(region.h + dh, MIN_MASK_EDGE, maxH)),
  };
}

export function isValidMask(region: MaskRegion): boolean {
  return (
    typeof region.label === "string" &&
    region.label.trim().length > 0 &&
    region.w >= MIN_MASK_EDGE &&
    region.h >= MIN_MASK_EDGE &&
    region.x >= 0 &&
    region.y >= 0 &&
    region.x + region.w <= 1.0001 &&
    region.y + region.h <= 1.0001
  );
}

/** Validate the editor's mask list; returns a readable error or null. */
export function validateMasks(masks: MaskRegion[]): string | null {
  if (masks.length === 0) return "请至少画一个遮罩。";
  if (masks.length > MAX_MASK_COUNT) return `最多 ${MAX_MASK_COUNT} 个遮罩。`;
  const emptyIndex = masks.findIndex((mask) => mask.label.trim().length === 0);
  if (emptyIndex >= 0) return `第 ${emptyIndex + 1} 个遮罩还没有填写答案标签。`;
  const invalid = masks.find((mask) => !isValidMask(mask));
  if (invalid) return "有遮罩超出图片范围或尺寸过小，请调整。";
  return null;
}

export function createMaskRegion(
  id: string,
  box: { x: number; y: number; w: number; h: number },
  shape: "rect" | "ellipse" = "rect",
): MaskRegion {
  return clampMaskRegion({
    id,
    shape,
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    label: "",
  });
}
