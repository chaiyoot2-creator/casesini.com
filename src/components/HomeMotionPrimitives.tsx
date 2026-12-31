"use client";

import { useCallback, useEffect, useRef } from "react";

function joinClasses(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface HeroEntranceProps {
  children: React.ReactNode;
  step?: 0 | 1 | 2 | 3 | 4;
  className?: string;
}

/**
 * Pure CSS staggered mount entrance for above-the-fold Hero elements.
 * Uses GPU-composited transform + opacity and resolves visible even without JS.
 */
export function HeroEntrance({
  children,
  step = 0,
  className,
}: HeroEntranceProps) {
  return (
    <div
      className={joinClasses("lab-hero-enter", className)}
      data-step={String(step)}
    >
      {children}
    </div>
  );
}

export interface ScrollRevealProps {
  children: React.ReactNode;
  delayMs?: number;
  y?: number;
  className?: string;
  as?: "div" | "section" | "article" | "li";
}

/**
 * SSR-safe, once-only IntersectionObserver scroll reveal.
 * Renders visible by default during SSR and initial paint; only arms the
 * reveal animation on client mount for elements positioned below the fold.
 */
export function ScrollReveal({
  children,
  delayMs = 0,
  y = 16,
  className,
  as = "div",
}: ScrollRevealProps) {
  const elRef = useRef<HTMLElement | null>(null);
  const setRef = useCallback((node: HTMLElement | null) => {
    elRef.current = node;
  }, []);

  useEffect(() => {
    const el = elRef.current;
    if (!el || el.dataset.reveal === "visible") return;

    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      el.dataset.reveal = "visible";
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 0.96) {
      el.dataset.reveal = "visible";
      return;
    }

    el.dataset.reveal = "hidden";

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting ||
            entry.boundingClientRect.top <= window.innerHeight
          ) {
            el.dataset.reveal = "visible";
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -24px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const Tag = as;
  const style = {
    "--reveal-delay": `${delayMs}ms`,
    "--reveal-y": `${y}px`,
  } as React.CSSProperties;

  return (
    <Tag
      ref={setRef}
      className={joinClasses("lab-reveal", className)}
      style={style}
    >
      {children}
    </Tag>
  );
}

export interface SpotlightSurfaceProps {
  children: React.ReactNode;
  tone?: "cyan" | "amber" | "emerald" | "neutral";
  interactive?: boolean;
  className?: string;
}

/**
 * Pointer-tracked specular radial sheen surface.
 * Updates CSS custom properties directly on the DOM ref (zero React re-renders).
 */
export function SpotlightSurface({
  children,
  tone = "cyan",
  interactive = false,
  className,
}: SpotlightSurfaceProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "touch") return;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      el.style.setProperty(
        "--spot-x",
        `${Math.round(event.clientX - rect.left)}px`
      );
      el.style.setProperty(
        "--spot-y",
        `${Math.round(event.clientY - rect.top)}px`
      );
    },
    []
  );

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      data-tone={tone}
      className={joinClasses(
        "lab-spotlight",
        interactive && "lab-card-lift",
        className
      )}
    >
      {children}
    </div>
  );
}

export interface TelemetryPulseProps {
  tone?: "emerald" | "amber" | "cyan";
  size?: "sm" | "md";
  className?: string;
}

/**
 * Crisp live hardware LED telemetry indicator with GPU-composited halo ring.
 */
export function TelemetryPulse({
  tone = "emerald",
  size = "sm",
  className,
}: TelemetryPulseProps) {
  return (
    <span
      aria-hidden="true"
      data-tone={tone}
      data-size={size}
      className={joinClasses("lab-pulse", className)}
    />
  );
}

export interface PipelineRevealProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Wraps the 6-stage pre-order workflow pipeline and triggers a one-shot
 * GPU scaleX/scaleY energy beam along `.lab-pipeline-rail` when in view.
 */
export function PipelineReveal({ children, className }: PipelineRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || el.dataset.active === "true") return;

    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      el.dataset.active = "true";
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 0.96) {
      el.dataset.active = "true";
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting ||
            entry.boundingClientRect.top <= window.innerHeight
          ) {
            el.dataset.active = "true";
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -24px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={joinClasses("lab-pipeline", className)}>
      {children}
    </div>
  );
}
