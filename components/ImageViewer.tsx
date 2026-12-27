"use client";

import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { useModalLayer } from "@/lib/useModalLayer";
import { useObjectUrl } from "@/lib/useObjectUrl";
import type { MedImage } from "@/lib/schema";
import { IconReset, IconX, IconZoomIn, IconZoomOut } from "./icons";

export interface ImageViewerProps {
  image: MedImage;
  title: string;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 6;

export function ImageViewer({ image, title, onClose }: ImageViewerProps) {
  const url = useObjectUrl(image.blob);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const pinchRef = useRef<{
    distance: number;
    scale: number;
  } | null>(null);

  useModalLayer("image-viewer", onClose);

  const clampScale = (value: number) =>
    Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));

  const setZoom = (next: number) => {
    const value = clampScale(next);
    setScale(value);
    if (value === 1) setOffset({ x: 0, y: 0 });
  };

  const reset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    if (pointersRef.current.size === 1) {
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: offset.x,
        offsetY: offset.y,
      };
      pinchRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const [first, second] = Array.from(pointersRef.current.values());
      pinchRef.current = {
        distance: Math.hypot(first.x - second.x, first.y - second.y) || 1,
        scale,
      };
      dragRef.current = null;
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const [first, second] = Array.from(pointersRef.current.values());
      const distance = Math.hypot(first.x - second.x, first.y - second.y) || 1;
      setZoom(pinchRef.current.scale * (distance / pinchRef.current.distance));
      return;
    }
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      setOffset({
        x: drag.offsetX + (event.clientX - drag.startX),
        y: drag.offsetY + (event.clientY - drag.startY),
      });
    }
  };

  const onPointerUpOrCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 1) {
      const [pointerId, point] = Array.from(pointersRef.current.entries())[0];
      dragRef.current = {
        pointerId,
        startX: point.x,
        startY: point.y,
        offsetX: offset.x,
        offsetY: offset.y,
      };
    } else {
      dragRef.current = null;
    }
  };

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    setZoom(scale * (event.deltaY < 0 ? 1.12 : 0.89));
  };

  return (
    <div
      className="overlay image-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`查看大图：${title}`}
      data-testid="image-viewer"
    >
      <header className="viewer-head">
        <div>
          <span className="eyebrow">IMAGE VIEWER</span>
          <h2>{title}</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="关闭大图"
          data-testid="viewer-close"
        >
          <IconX size={20} />
        </button>
      </header>
      <div
        className="viewer-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUpOrCancel}
        onPointerCancel={onPointerUpOrCancel}
        onWheel={onWheel}
        onDoubleClick={() => setZoom(scale > 1 ? 1 : 2)}
      >
        {url ? (
          <img
            src={url}
            alt={title}
            draggable={false}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            }}
          />
        ) : (
          <p>无法显示图片。</p>
        )}
      </div>
      <footer className="viewer-controls">
        <span className="viewer-hint">双指缩放 · 拖动 · 滚轮 · 双击</span>
        <div className="viewer-buttons">
          <button
            type="button"
            className="icon-button"
            onClick={() => setZoom(scale / 1.25)}
            aria-label="缩小"
            disabled={scale <= MIN_SCALE}
          >
            <IconZoomOut size={18} />
          </button>
          <span className="viewer-scale">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            className="icon-button"
            onClick={() => setZoom(scale * 1.25)}
            aria-label="放大"
            disabled={scale >= MAX_SCALE}
          >
            <IconZoomIn size={18} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={reset}
            aria-label="重置缩放"
          >
            <IconReset size={18} />
          </button>
        </div>
      </footer>
    </div>
  );
}
