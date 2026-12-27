import { describe, expect, it } from "vitest";
import {
  clampMaskRegion,
  createMaskRegion,
  MAX_IMAGE_BYTES,
  moveMask,
  normalizeBox,
  resizeMask,
  validateImageFile,
  validateMasks,
} from "./image";
import type { MaskRegion } from "./schema";

function mask(overrides: Partial<MaskRegion> = {}): MaskRegion {
  return {
    id: "m1",
    shape: "rect",
    x: 0.2,
    y: 0.2,
    w: 0.2,
    h: 0.2,
    label: "答案",
    ...overrides,
  };
}

describe("image file validation", () => {
  it("accepts PNG/JPEG/WebP and rejects SVG, other types and oversize", () => {
    expect(
      validateImageFile({ name: "a.png", type: "image/png", size: 1024 }),
    ).toBeNull();
    expect(
      validateImageFile({ name: "a.jpg", type: "image/jpeg", size: 1024 }),
    ).toBeNull();
    expect(
      validateImageFile({ name: "a.webp", type: "image/webp", size: 1024 }),
    ).toBeNull();
    expect(
      validateImageFile({ name: "a.svg", type: "image/svg+xml", size: 1024 }),
    ).toContain("SVG");
    expect(
      validateImageFile({ name: "a.svg", type: "image/png", size: 1024 }),
    ).toContain("SVG");
    expect(
      validateImageFile({ name: "a.gif", type: "image/gif", size: 1024 }),
    ).toContain("PNG");
    expect(
      validateImageFile({
        name: "a.png",
        type: "image/png",
        size: MAX_IMAGE_BYTES + 1,
      }),
    ).toContain("10 MB");
    expect(
      validateImageFile({ name: "a.png", type: "image/png", size: 0 }),
    ).toContain("为空");
  });
});

describe("mask geometry", () => {
  it("normalizes a reverse-dragged box", () => {
    expect(normalizeBox(0.6, 0.7, 0.2, 0.3)).toEqual({
      x: 0.2,
      y: 0.3,
      w: 0.4,
      h: 0.4,
    });
  });

  it("clamps boxes to the image and enforces a minimum edge", () => {
    const clamped = clampMaskRegion(
      mask({ x: 0.95, y: 0.95, w: 0.3, h: 0.3 }),
    );
    expect(clamped.x + clamped.w).toBeLessThanOrEqual(1.0001);
    expect(clamped.y + clamped.h).toBeLessThanOrEqual(1.0001);
    expect(clamped.w).toBeGreaterThanOrEqual(0.005);
    expect(clamped.h).toBeGreaterThanOrEqual(0.005);
  });

  it("moves and resizes masks while staying in bounds", () => {
    const moved = moveMask(mask(), 0.5, -0.5);
    expect(moved.x).toBeCloseTo(0.7, 5);
    expect(moved.y).toBeCloseTo(0, 5);
    expect(moved.w).toBeCloseTo(0.2, 5);

    const resized = resizeMask(mask({ x: 0.8, w: 0.2 }), 0.5, 0.5);
    expect(resized.w).toBeLessThanOrEqual(0.2001);
    expect(resized.x + resized.w).toBeLessThanOrEqual(1.0001);

    const tiny = resizeMask(mask(), -100, -100);
    expect(tiny.w).toBeGreaterThanOrEqual(0.005);
    expect(tiny.h).toBeGreaterThanOrEqual(0.005);
  });

  it("validates masks before save", () => {
    expect(validateMasks([])).toContain("至少");
    expect(validateMasks([mask({ label: "   " })])).toContain("答案标签");
    expect(validateMasks([mask()])).toBeNull();
    expect(
      validateMasks(Array.from({ length: 31 }, (_, i) => mask({ id: `m${i}` }))),
    ).toContain("30");
  });

  it("creates a new mask with an empty label for the editor", () => {
    const created = createMaskRegion("m", { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, "ellipse");
    expect(created.id).toBe("m");
    expect(created.shape).toBe("ellipse");
    expect(created.label).toBe("");
    expect(created.w).toBe(0.2);
  });
});
