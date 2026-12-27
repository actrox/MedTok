"use client";

import { useEffect, useState, type RefObject } from "react";

export interface FitSize {
  width: number;
  height: number;
}

/**
 * Size an image wrapper so it exactly matches the displayed image inside a
 * fixed-ratio stage. Keeps normalized mask overlays aligned on every screen.
 */
export function useFitSize(
  stageRef: RefObject<HTMLElement | null>,
  sourceWidth: number,
  sourceHeight: number,
): FitSize | null {
  const [size, setSize] = useState<FitSize | null>(null);

  useEffect(() => {
    const element = stageRef.current;
    if (!element || sourceWidth <= 0 || sourceHeight <= 0) return;

    const update = () => {
      const style = window.getComputedStyle(element);
      const padX =
        (Number.parseFloat(style.paddingLeft) || 0) +
        (Number.parseFloat(style.paddingRight) || 0);
      const padY =
        (Number.parseFloat(style.paddingTop) || 0) +
        (Number.parseFloat(style.paddingBottom) || 0);
      const availableWidth = Math.max(0, element.clientWidth - padX);
      const availableHeight = Math.max(0, element.clientHeight - padY);
      if (availableWidth <= 0 || availableHeight <= 0) {
        setSize(null);
        return;
      }
      const scale = Math.min(
        1,
        availableWidth / sourceWidth,
        availableHeight / sourceHeight,
      );
      setSize({
        width: Math.max(1, Math.round(sourceWidth * scale)),
        height: Math.max(1, Math.round(sourceHeight * scale)),
      });
    };

    update();
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    observer?.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [stageRef, sourceWidth, sourceHeight]);

  return size;
}
