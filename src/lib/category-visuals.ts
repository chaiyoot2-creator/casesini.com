import type { ProductCategory } from "@/db/schema";

/**
 * Server-safe static asset paths for category & fallback visuals.
 * Kept outside `"use client"` modules so React Server Components resolve real strings.
 */
export const CATEGORY_VISUAL_IMAGES: Record<ProductCategory, string> = {
  "mini-pc": "/images/categories/mini-pc.webp",
  "edge-ai": "/images/categories/edge-ai.webp",
  "local-ai": "/images/categories/local-ai.webp",
  "lab-outlet": "/images/categories/lab-outlet.webp",
  "ai-companions": "/images/categories/ai-companions.webp",
  "ai-robotics": "/images/categories/ai-robotics.webp",
  gadgets: "/images/categories/gadgets.webp",
  "phone-cases": "/images/categories/phone-cases.webp",
  accessories: "/images/categories/accessories.webp",
};

export const HERO_SHOWCASE_IMAGE = "/images/hero-lab-showcase.webp";
