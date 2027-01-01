"use client";

import React, { useState } from "react";
import type { ProductCategory } from "@/db/schema";
import { CATEGORY_VISUAL_IMAGES } from "@/lib/category-visuals";

interface ProductVisualProps {
  src?: string | null;
  alt: string;
  category: ProductCategory;
  sku?: string;
  className?: string;
  stampLabel?: string;
  priority?: boolean;
}

function HardwareSchematic({
  category,
  sku,
  stampLabel,
}: {
  category: ProductCategory;
  sku?: string;
  stampLabel?: string;
}) {
  return (
    <div className="tech-grid-bg tech-radial-bg relative flex h-full w-full items-center justify-center overflow-hidden bg-[var(--bg-subtle)] p-6 select-none">
      {/* Corner reticle ticks */}
      <span className="pointer-events-none absolute top-3 left-3 h-3 w-3 border-t border-l border-[var(--border-strong)]" />
      <span className="pointer-events-none absolute top-3 right-3 h-3 w-3 border-t border-r border-[var(--border-strong)]" />
      <span className="pointer-events-none absolute bottom-3 left-3 h-3 w-3 border-b border-l border-[var(--border-strong)]" />
      <span className="pointer-events-none absolute bottom-3 right-3 h-3 w-3 border-b border-r border-[var(--border-strong)]" />

      <svg
        viewBox="0 0 320 200"
        className="h-full max-h-[82%] w-full max-w-[84%] text-[var(--accent-cyan-text)]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`${category} hardware schematic`}
      >
        {/* Subtle technical axis */}
        <line x1="20" y1="176" x2="300" y2="176" stroke="var(--border-hairline)" strokeDasharray="3 3" />
        <line x1="160" y1="16" x2="160" y2="184" stroke="var(--border-hairline)" strokeDasharray="2 4" />

        {category === "mini-pc" ? (
          <g>
            {/* Isometric chamfered Mini PC chassis */}
            <path
              d="M68 78 L160 44 L252 78 L252 128 L160 162 L68 128 Z"
              fill="var(--bg-surface)"
              stroke="var(--border-strong)"
              strokeWidth="1.5"
            />
            <path
              d="M68 78 L160 112 L252 78"
              stroke="var(--accent-cyan)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <path
              d="M160 112 L160 162"
              stroke="var(--border-strong)"
              strokeWidth="1.2"
            />
            {/* Top thermal vents */}
            <line x1="116" y1="74" x2="164" y2="57" stroke="var(--accent-cyan)" strokeOpacity="0.35" strokeWidth="1.2" />
            <line x1="128" y1="79" x2="176" y2="62" stroke="var(--accent-cyan)" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="140" y1="84" x2="188" y2="67" stroke="var(--accent-cyan)" strokeOpacity="0.55" strokeWidth="1.2" />
            <line x1="152" y1="89" x2="200" y2="72" stroke="var(--accent-cyan)" strokeOpacity="0.65" strokeWidth="1.2" />
            {/* Front I/O ports: power + USB4 + OCuLink */}
            <circle cx="88" cy="112" r="4" stroke="var(--accent-amber)" strokeWidth="1.4" />
            <rect x="102" y="114" width="12" height="5" rx="2" transform="rotate(20 102 114)" stroke="var(--accent-cyan-text)" strokeWidth="1.2" />
            <rect x="120" y="121" width="12" height="5" rx="2" transform="rotate(20 120 121)" stroke="var(--accent-cyan-text)" strokeWidth="1.2" />
            <rect x="138" y="128" width="13" height="6" rx="1.5" transform="rotate(20 138 128)" stroke="var(--accent-amber)" strokeWidth="1.2" />
            {/* Side RJ45 & intake slats */}
            <rect x="180" y="122" width="13" height="10" rx="1.5" transform="skewY(-20) translate(0,66)" stroke="var(--ink-muted)" strokeOpacity="0.7" />
            <text x="160" y="34" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              OCuLink // DUAL USB4 // 50 TOPS
            </text>
          </g>
        ) : category === "edge-ai" ? (
          <g>
            {/* PCB carrier board */}
            <rect x="64" y="44" width="192" height="114" rx="8" fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth="1.5" />
            {/* Mounting holes */}
            <circle cx="76" cy="56" r="4" stroke="var(--ink-subtle)" strokeWidth="1.2" />
            <circle cx="244" cy="56" r="4" stroke="var(--ink-subtle)" strokeWidth="1.2" />
            <circle cx="76" cy="146" r="4" stroke="var(--ink-subtle)" strokeWidth="1.2" />
            <circle cx="244" cy="146" r="4" stroke="var(--ink-subtle)" strokeWidth="1.2" />
            {/* SoM heatsink core */}
            <rect x="116" y="66" width="88" height="70" rx="4" fill="var(--bg-elevated)" stroke="var(--accent-cyan)" strokeWidth="1.4" />
            <line x1="128" y1="74" x2="128" y2="128" stroke="var(--accent-cyan)" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="140" y1="74" x2="140" y2="128" stroke="var(--accent-cyan)" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="152" y1="74" x2="152" y2="128" stroke="var(--accent-cyan)" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="164" y1="74" x2="164" y2="128" stroke="var(--accent-cyan)" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="176" y1="74" x2="176" y2="128" stroke="var(--accent-cyan)" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="188" y1="74" x2="188" y2="128" stroke="var(--accent-cyan)" strokeOpacity="0.45" strokeWidth="1.2" />
            {/* PCB traces */}
            <path d="M116 86 H90 L82 78" stroke="var(--accent-cyan-text)" strokeOpacity="0.6" strokeWidth="1.1" />
            <path d="M116 112 H88 L82 118" stroke="var(--accent-cyan-text)" strokeOpacity="0.6" strokeWidth="1.1" />
            <path d="M204 86 H230 L238 78" stroke="var(--accent-amber)" strokeOpacity="0.8" strokeWidth="1.1" />
            <path d="M204 112 H232 L238 118" stroke="var(--accent-amber)" strokeOpacity="0.8" strokeWidth="1.1" />
            {/* CSI / GPIO headers */}
            <rect x="106" y="144" width="108" height="7" rx="1" stroke="var(--ink-muted)" strokeOpacity="0.6" />
            <text x="160" y="34" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              EDGE SOM // 67 TOPS INT8 // 25W
            </text>
          </g>
        ) : category === "local-ai" ? (
          <g>
            {/* Compact Local AI Workstation Tower */}
            <rect x="92" y="36" width="136" height="126" rx="10" fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth="1.5" />
            {/* Dual cooling fans / GPU turbine silhouette */}
            <circle cx="132" cy="94" r="24" fill="var(--bg-elevated)" stroke="var(--accent-cyan)" strokeWidth="1.4" />
            <circle cx="132" cy="94" r="8" stroke="var(--accent-amber)" strokeWidth="1.3" />
            <circle cx="188" cy="94" r="24" fill="var(--bg-elevated)" stroke="var(--accent-cyan)" strokeWidth="1.4" />
            <circle cx="188" cy="94" r="8" stroke="var(--accent-amber)" strokeWidth="1.3" />
            {/* Airflow lines */}
            <path d="M62 84 H84 M62 94 H84 M62 104 H84" stroke="var(--accent-cyan)" strokeOpacity="0.4" strokeWidth="1.2" />
            <path d="M236 84 H258 M236 94 H258 M236 104 H258" stroke="var(--accent-amber)" strokeOpacity="0.55" strokeWidth="1.2" />
            {/* VRAM block indicator */}
            <rect x="108" y="132" width="22" height="10" rx="2" fill="var(--accent-cyan)" fillOpacity="0.25" stroke="var(--accent-cyan)" strokeWidth="1" />
            <rect x="135" y="132" width="22" height="10" rx="2" fill="var(--accent-cyan)" fillOpacity="0.25" stroke="var(--accent-cyan)" strokeWidth="1" />
            <rect x="162" y="132" width="22" height="10" rx="2" fill="var(--accent-cyan)" fillOpacity="0.25" stroke="var(--accent-cyan)" strokeWidth="1" />
            <rect x="189" y="132" width="22" height="10" rx="2" fill="var(--accent-amber)" fillOpacity="0.25" stroke="var(--accent-amber)" strokeWidth="1" />
            <rect x="108" y="50" width="104" height="6" rx="3" stroke="var(--border-strong)" />
            <text x="160" y="26" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              UNIFIED 128GB // 256-BIT // 70B LLM
            </text>
          </g>
        ) : category === "lab-outlet" ? (
          <g>
            {/* Refurbished Aluminum Mini Desktop + QC Shield */}
            <rect x="64" y="76" width="128" height="68" rx="14" fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth="1.6" />
            <line x1="78" y1="126" x2="112" y2="126" stroke="var(--ink-muted)" strokeWidth="2" strokeLinecap="round" />
            <circle cx="172" cy="126" r="3" fill="var(--accent-emerald)" />
            {/* QC Verified Shield Badge */}
            <path
              d="M226 56 L256 68 V100 C256 122 242 138 226 146 C210 138 196 122 196 100 V68 Z"
              fill="var(--bg-elevated)"
              stroke="var(--accent-emerald)"
              strokeWidth="1.6"
            />
            <path
              d="M214 100 L223 109 L240 90"
              stroke="var(--accent-emerald)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <text x="160" y="34" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              LAB OUTLET // REFURBISHED // QC VERIFIED
            </text>
          </g>
        ) : category === "ai-companions" ? (
          <g>
            {/* Compact Desktop AI Companion Robot */}
            <rect x="108" y="42" width="104" height="72" rx="22" fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth="1.6" />
            <rect x="120" y="54" width="80" height="48" rx="14" fill="var(--bg-canvas)" stroke="var(--accent-cyan)" strokeWidth="1.3" />
            <rect x="138" y="69" width="14" height="20" rx="6" fill="var(--accent-cyan)" fillOpacity="0.85" />
            <rect x="168" y="69" width="14" height="20" rx="6" fill="var(--accent-cyan)" fillOpacity="0.85" />
            <ellipse cx="160" cy="122" rx="36" ry="7" fill="none" stroke="var(--accent-amber)" strokeWidth="1.6" />
            <path d="M118 126 C118 120 202 120 202 126 L212 158 C212 164 108 164 108 158 Z" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="1.5" />
            <text x="160" y="28" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              VOICE AI // OLED FACE // DESK COMPANION
            </text>
          </g>
        ) : category === "ai-robotics" ? (
          <g>
            {/* 6-DOF Developer Robotic Arm Schematic */}
            <rect x="114" y="146" width="92" height="16" rx="4" fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth="1.5" />
            <circle cx="160" cy="134" r="14" fill="var(--bg-elevated)" stroke="var(--accent-amber)" strokeWidth="1.5" />
            <line x1="160" y1="120" x2="196" y2="74" stroke="var(--border-strong)" strokeWidth="10" strokeLinecap="round" />
            <line x1="160" y1="120" x2="196" y2="74" stroke="var(--accent-cyan)" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="196" cy="74" r="11" fill="var(--bg-elevated)" stroke="var(--accent-cyan)" strokeWidth="1.4" />
            <line x1="186" y1="74" x2="124" y2="62" stroke="var(--border-strong)" strokeWidth="8" strokeLinecap="round" />
            <line x1="186" y1="74" x2="124" y2="62" stroke="var(--accent-cyan)" strokeWidth="1.3" strokeLinecap="round" />
            <circle cx="124" cy="62" r="8" fill="var(--bg-elevated)" stroke="var(--accent-amber)" strokeWidth="1.4" />
            <path d="M116 58 L98 50 M116 66 L98 74" stroke="var(--ink-primary)" strokeWidth="2" strokeLinecap="round" />
            <text x="160" y="28" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              6-DOF // ROS2 // EMBODIED AI ROBOTICS
            </text>
          </g>
        ) : category === "phone-cases" ? (
          <g>
            {/* Phone case shell silhouette */}
            <rect x="116" y="28" width="88" height="142" rx="18" fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth="1.6" />
            {/* Subtle aramid weave diagonal pattern lines */}
            <line x1="126" y1="158" x2="194" y2="90" stroke="var(--border-hairline)" strokeWidth="1" />
            <line x1="126" y1="142" x2="194" y2="74" stroke="var(--border-hairline)" strokeWidth="1" />
            <line x1="126" y1="126" x2="194" y2="58" stroke="var(--border-hairline)" strokeWidth="1" />
            {/* CNC camera bezel */}
            <rect x="128" y="39" width="38" height="38" rx="9" fill="var(--bg-elevated)" stroke="var(--accent-amber)" strokeWidth="1.5" />
            <circle cx="139" cy="50" r="6" stroke="var(--ink-muted)" strokeWidth="1.2" />
            <circle cx="139" cy="66" r="6" stroke="var(--ink-muted)" strokeWidth="1.2" />
            <circle cx="155" cy="58" r="6" stroke="var(--ink-muted)" strokeWidth="1.2" />
            {/* MagSafe ring */}
            <circle cx="160" cy="112" r="22" stroke="var(--accent-cyan)" strokeWidth="2" strokeOpacity="0.85" />
            <line x1="160" y1="138" x2="160" y2="152" stroke="var(--accent-cyan)" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.85" />
            <text x="160" y="18" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              600D ARAMID // N52 MAG // CNC BEZEL
            </text>
          </g>
        ) : category === "gadgets" ? (
          <g>
            {/* Telemetry deck + rotary knob */}
            <rect x="68" y="54" width="184" height="96" rx="10" fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth="1.5" />
            {/* IPS display panel */}
            <rect x="82" y="68" width="96" height="68" rx="5" fill="var(--bg-canvas)" stroke="var(--accent-cyan)" strokeWidth="1.3" />
            {/* Telemetry bars */}
            <rect x="92" y="110" width="10" height="16" fill="var(--accent-cyan)" fillOpacity="0.7" />
            <rect x="108" y="96" width="10" height="30" fill="var(--accent-cyan)" fillOpacity="0.85" />
            <rect x="124" y="84" width="10" height="42" fill="var(--accent-amber)" fillOpacity="0.9" />
            <rect x="140" y="102" width="10" height="24" fill="var(--accent-emerald)" fillOpacity="0.8" />
            <rect x="156" y="90" width="10" height="36" fill="var(--accent-cyan)" fillOpacity="0.65" />
            {/* Rotary encoder knob */}
            <circle cx="216" cy="88" r="20" fill="var(--bg-elevated)" stroke="var(--accent-amber)" strokeWidth="1.6" />
            <line x1="216" y1="74" x2="216" y2="83" stroke="var(--accent-amber)" strokeWidth="2" strokeLinecap="round" />
            {/* 6 macro keys */}
            <rect x="192" y="116" width="13" height="9" rx="2" stroke="var(--ink-muted)" />
            <rect x="209" y="116" width="13" height="9" rx="2" stroke="var(--ink-muted)" />
            <rect x="226" y="116" width="13" height="9" rx="2" stroke="var(--ink-muted)" />
            <rect x="192" y="128" width="13" height="9" rx="2" stroke="var(--ink-muted)" />
            <rect x="209" y="128" width="13" height="9" rx="2" stroke="var(--ink-muted)" />
            <rect x="226" y="128" width="13" height="9" rx="2" stroke="var(--ink-muted)" />
            <text x="160" y="42" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              USB-C IPS // CNC ROTARY // 6-KEY
            </text>
          </g>
        ) : (
          <g>
            {/* OCuLink eGPU dock open-frame blueprint */}
            <rect x="64" y="98" width="192" height="44" rx="6" fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth="1.5" />
            {/* GPU PCB standing vertical */}
            <rect x="86" y="54" width="130" height="48" rx="4" fill="var(--bg-elevated)" stroke="var(--accent-cyan)" strokeWidth="1.4" />
            <circle cx="122" cy="78" r="14" stroke="var(--ink-muted)" strokeWidth="1.2" />
            <circle cx="162" cy="78" r="14" stroke="var(--ink-muted)" strokeWidth="1.2" />
            {/* PCIe slot + shielded OCuLink cable */}
            <line x1="96" y1="108" x2="206" y2="108" stroke="var(--accent-amber)" strokeWidth="2.4" />
            <path d="M216 120 H248 C264 120 264 78 242 78" stroke="var(--accent-cyan)" strokeWidth="2" />
            <rect x="80" y="122" width="44" height="10" rx="2" stroke="var(--ink-muted)" strokeOpacity="0.7" />
            <rect x="134" y="122" width="22" height="10" rx="2" stroke="var(--accent-amber)" strokeOpacity="0.85" />
            <text x="160" y="40" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9" fontFamily="monospace">
              PCIe 4.0 x4 // 64Gbps OCULINK
            </text>
          </g>
        )}
      </svg>

      <div className="pointer-events-none absolute right-3 bottom-2.5 flex items-center gap-2 font-mono text-[10px] tracking-wider text-[var(--ink-subtle)]">
        {sku ? <span className="hidden sm:inline">{sku}</span> : null}
        <span>{stampLabel ?? "SCHEMATIC // PRE-ORDER SPEC"}</span>
      </div>
    </div>
  );
}

export function ProductVisual({
  src,
  alt,
  category,
  sku,
  className = "",
  stampLabel,
  priority = false,
}: ProductVisualProps) {
  const [primaryError, setPrimaryError] = useState(false);
  const [fallbackError, setFallbackError] = useState(false);

  const hasPrimary = Boolean(src && src.trim().length > 0 && !primaryError);
  const resolvedSrc = hasPrimary
    ? src!.trim()
    : !fallbackError
      ? CATEGORY_VISUAL_IMAGES[category]
      : null;

  if (resolvedSrc) {
    return (
      <div className={`relative h-full w-full overflow-hidden bg-[var(--bg-subtle)] ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={resolvedSrc}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onError={() => {
            if (hasPrimary) setPrimaryError(true);
            else setFallbackError(true);
          }}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div className={`relative h-full w-full ${className}`}>
      <HardwareSchematic category={category} sku={sku} stampLabel={stampLabel} />
    </div>
  );
}
