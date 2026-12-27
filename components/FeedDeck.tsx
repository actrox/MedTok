"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type ReactNode,
} from "react";
import type { ReviewItem } from "@/lib/schema";

export interface FeedDeckHandle {
  scrollToIndex: (index: number, behavior?: ScrollBehavior) => void;
}

export interface FeedDeckProps {
  items: ReviewItem[];
  activeIndex: number;
  visible: boolean;
  onActiveIndexChange: (index: number) => void;
  renderItem: (item: ReviewItem, index: number, active: boolean) => ReactNode;
  endContent: ReactNode;
  label: string;
  testId?: string;
  panelId?: string;
}

export const FeedDeck = forwardRef<FeedDeckHandle, FeedDeckProps>(
  function FeedDeck(
    {
      items,
      activeIndex,
      visible,
      onActiveIndexChange,
      renderItem,
      endContent,
      label,
      testId,
      panelId,
    },
    ref,
  ) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const rafRef = useRef<number | null>(null);
    const lastReportedRef = useRef(activeIndex);
    const wasVisibleRef = useRef(visible);

    useImperativeHandle(
      ref,
      () => ({
        scrollToIndex(index, behavior = "smooth") {
          const element = scrollRef.current;
          if (!element) return;
          const clamped = Math.max(0, Math.min(index, items.length));
          const reduced =
            typeof window.matchMedia === "function" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          element.scrollTo({
            top: clamped * element.clientHeight,
            behavior: reduced ? "auto" : behavior,
          });
        },
      }),
      [items.length],
    );

    useEffect(() => {
      lastReportedRef.current = activeIndex;
    }, [activeIndex]);

    useEffect(() => {
      const element = scrollRef.current;
      if (!element) return;
      if (visible && !wasVisibleRef.current) {
        // Restore the exact position when a tab becomes visible again.
        const top = activeIndex * element.clientHeight;
        if (Math.abs(element.scrollTop - top) > 1) element.scrollTop = top;
        lastReportedRef.current = activeIndex;
      }
      wasVisibleRef.current = visible;
    }, [visible, activeIndex]);

    useEffect(
      () => () => {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      },
      [],
    );

    const handleScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const element = scrollRef.current;
        if (!element) return;
        const height = element.clientHeight || 1;
        const index = Math.max(
          0,
          Math.min(items.length, Math.round(element.scrollTop / height)),
        );
        if (index !== lastReportedRef.current) {
          lastReportedRef.current = index;
          onActiveIndexChange(index);
        }
      });
    };

    return (
      <div
        className={`feed-pane${visible ? " is-visible" : ""}`}
        aria-hidden={!visible}
        data-testid={testId}
        id={panelId}
        role="tabpanel"
        aria-label={label}
      >
        <div
          className="feed-scroll"
          ref={scrollRef}
          onScroll={handleScroll}
          aria-label={label}
          tabIndex={visible ? 0 : -1}
        >
          {items.map((item, index) => (
            <div
              className="feed-slide"
              key={item.id}
              data-testid={
                visible && index === activeIndex ? "feed-slide-active" : undefined
              }
              data-item-id={item.id}
            >
              {renderItem(item, index, index === activeIndex)}
            </div>
          ))}
          <div className="feed-slide feed-slide-end" data-testid="feed-end">
            {endContent}
          </div>
        </div>
      </div>
    );
  },
);
