import React from "react";

interface BrandMarkProps {
  className?: string;
}

/**
 * CASESINI Silicon Processor "C" Mark (Concept C).
 * Adapts automatically to Dark & Light themes via `currentColor` on the outer
 * chamfered processor shell and semantic cyan/amber accents on the inner core.
 */
export function BrandMark({ className = "h-8 w-8" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top IC pins */}
      <path
        d="M21 5V11M28 5V11M35 5V11M42 5V11"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Bottom IC pins */}
      <path
        d="M21 53V59M28 53V59M35 53V59M42 53V59"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Left IC pins */}
      <path
        d="M5 21H11M5 28H11M5 36H11M5 43H11"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />

      {/* Outer chamfered octagonal Processor "C" chassis */}
      <path
        d="M54 25V20.5L44.5 11H20.5L11 20.5V43.5L20.5 53H44.5L54 43.5V39H43.5L39.5 43H24.5L20.5 39V25L24.5 21H39.5L43.5 25H54Z"
        fill="currentColor"
      />

      {/* Subtle internal circuit notch on left spine */}
      <path
        d="M15.5 27.5L18.5 30.5V33.5L15.5 36.5"
        stroke="var(--bg-canvas)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Inner Silicon Core "C" — Cyan-Teal primary die */}
      <path
        d="M39 25H26.5L24 27.5V36.5L26.5 39H31L36 34H30V30H39V25Z"
        fill="var(--accent-cyan)"
      />

      {/* Inner Silicon Core — Electric Amber precision node */}
      <path
        d="M38 34L33 39H40.5L43 36.5V34H38Z"
        fill="var(--accent-amber)"
      />
    </svg>
  );
}

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_STYLES = {
  sm: { mark: "h-7 w-7", text: "text-base tracking-[0.14em]" },
  md: { mark: "h-8 w-8", text: "text-lg tracking-[0.15em]" },
  lg: { mark: "h-10 w-10", text: "text-2xl tracking-[0.16em]" },
} as const;

export function BrandLogo({ size = "md", className = "" }: BrandLogoProps) {
  const s = SIZE_STYLES[size];
  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <BrandMark className={`${s.mark} shrink-0 text-[var(--ink-primary)]`} />
      <span
        className={`font-display font-bold uppercase text-[var(--ink-primary)] whitespace-nowrap ${s.text}`}
      >
        CASESINI
      </span>
    </span>
  );
}
