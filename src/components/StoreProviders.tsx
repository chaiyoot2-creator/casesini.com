"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Currency, ShippingAddress } from "@/db/schema";
import type { CartItem } from "./types";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { resolveWholesaleUnitPrice } from "@/lib/pricing";
import { MAX_CART_QTY_PER_VARIANT } from "@/lib/payments/shipping";

export interface CustomerProfile {
  id: string;
  email: string | null;
  name: string;
  phone: string | null;
  avatar_url: string | null;
  has_password: boolean;
  line_linked: boolean;
  default_shipping_address: ShippingAddress | null;
}

const CART_STORAGE_KEY = "casesini_cart_v1";
const CURRENCY_STORAGE_KEY = "casesini_currency_v1";
const THEME_STORAGE_KEY = "casesini_theme_v1";

export type ThemeMode = "dark" | "light";

type ToastTone = "success" | "warning" | "error" | "info";

interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

interface StoreContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  currency: Currency;
  setCurrency: (currency: Currency) => void;
  cart: CartItem[];
  cartCount: number;
  subtotalThb: number;
  subtotalUsd: number;
  addItem: (item: Omit<CartItem, "qty">, qty?: number) => void;
  updateQty: (variantId: string, qty: number) => void;
  removeItem: (variantId: string) => void;
  clearCart: () => void;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  showToast: (message: string, tone?: ToastTone) => void;
  hydrated: boolean;
  customer: CustomerProfile | null;
  customerLoading: boolean;
  refreshCustomer: () => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProviders({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [currency, setCurrencyState] = useState<Currency>("THB");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [customerLoading, setCustomerLoading] = useState(true);

  const refreshCustomer = useCallback(async () => {
    try {
      const res = await fetch("/api/account/me", { cache: "no-store" });
      if (!res.ok) {
        setCustomer(null);
        return;
      }
      const data = await res.json();
      if (data?.authenticated && data?.customer) {
        setCustomer(data.customer as CustomerProfile);
      } else {
        setCustomer(null);
      }
    } catch {
      setCustomer(null);
    } finally {
      setCustomerLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/account/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.authenticated && data?.customer) {
          setCustomer(data.customer as CustomerProfile);
        } else {
          setCustomer(null);
        }
      })
      .catch(() => {
        if (active) setCustomer(null);
      })
      .finally(() => {
        if (active) setCustomerLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const id = window.setTimeout(() => {
      if (!active) return;
      try {
        const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (savedTheme === "light" || savedTheme === "dark") {
          setThemeState(savedTheme);
          document.documentElement.dataset.theme = savedTheme;
        }
        const savedCurrency = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
        if (savedCurrency === "THB" || savedCurrency === "USD") {
          setCurrencyState(savedCurrency);
        }
        const savedCart = window.localStorage.getItem(CART_STORAGE_KEY);
        if (savedCart) {
          const parsed = JSON.parse(savedCart);
          if (Array.isArray(parsed)) {
            setCart(
              parsed.filter(
                (x) => x && typeof x.variant_id === "string" && x.qty > 0
              )
            );
          }
        }
      } catch {
        // Ignore storage errors in restricted browsing contexts
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(id);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart, hydrated]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = next;
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      if (typeof document !== "undefined") {
        document.documentElement.dataset.theme = next;
      }
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const setCurrency = useCallback((next: Currency) => {
    setCurrencyState(next);
    try {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  }, []);

  const showToast = useCallback((message: string, tone: ToastTone = "success") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToast({ id, message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((prev) => (prev?.id === toast.id ? null : prev));
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const addItem = useCallback((item: Omit<CartItem, "qty">, qty = 1) => {
    const minQty = Math.max(1, item.moq ?? 1);
    const safeQty = Math.max(
      minQty,
      Math.min(MAX_CART_QTY_PER_VARIANT, Math.floor(qty))
    );
    setCart((prev) => {
      const existing = prev.find((entry) => entry.variant_id === item.variant_id);
      if (existing) {
        return prev.map((entry) =>
          entry.variant_id === item.variant_id
            ? {
                ...entry,
                moq: item.moq ?? entry.moq,
                tier_prices: item.tier_prices ?? entry.tier_prices,
                qty: Math.min(MAX_CART_QTY_PER_VARIANT, entry.qty + safeQty),
              }
            : entry
        );
      }
      return [...prev, { ...item, qty: safeQty }];
    });
  }, []);

  const updateQty = useCallback((variantId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((entry) => entry.variant_id !== variantId));
      return;
    }
    setCart((prev) =>
      prev.map((entry) => {
        if (entry.variant_id !== variantId) return entry;
        const minQty = Math.max(1, entry.moq ?? 1);
        const safeQty = Math.max(
          minQty,
          Math.min(MAX_CART_QTY_PER_VARIANT, Math.floor(qty))
        );
        return { ...entry, qty: safeQty };
      })
    );
  }, []);

  const removeItem = useCallback((variantId: string) => {
    setCart((prev) => prev.filter((entry) => entry.variant_id !== variantId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  );

  const subtotalThb = useMemo(
    () =>
      cart.reduce((sum, item) => {
        const { unitPrice } = resolveWholesaleUnitPrice({
          qty: item.qty,
          basePriceThb: item.price_thb,
          basePriceUsd: item.price_usd,
          tiers: item.tier_prices,
          currency: "THB",
        });
        return sum + unitPrice * item.qty;
      }, 0),
    [cart]
  );

  const subtotalUsd = useMemo(
    () =>
      cart.reduce((sum, item) => {
        const { unitPrice } = resolveWholesaleUnitPrice({
          qty: item.qty,
          basePriceThb: item.price_thb,
          basePriceUsd: item.price_usd,
          tiers: item.tier_prices,
          currency: "USD",
        });
        return sum + unitPrice * item.qty;
      }, 0),
    [cart]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      currency,
      setCurrency,
      cart,
      cartCount,
      subtotalThb,
      subtotalUsd,
      addItem,
      updateQty,
      removeItem,
      clearCart,
      cartOpen,
      setCartOpen,
      showToast,
      hydrated,
      customer,
      customerLoading,
      refreshCustomer,
    }),
    [
      theme,
      setTheme,
      toggleTheme,
      currency,
      setCurrency,
      cart,
      cartCount,
      subtotalThb,
      subtotalUsd,
      addItem,
      updateQty,
      removeItem,
      clearCart,
      cartOpen,
      showToast,
      hydrated,
      customer,
      customerLoading,
      refreshCustomer,
    ]
  );

  return (
    <StoreContext.Provider value={value}>
      {children}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 z-[70] max-w-xs sm:max-w-sm lg:bottom-6 lg:left-6 ${
            cartOpen ? "hidden sm:block" : ""
          }`}
        >
          <div
            className={`surface-elevated flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-2xl ${
              toast.tone === "success"
                ? "border-[var(--accent-emerald-border)]"
                : toast.tone === "warning"
                  ? "border-[var(--accent-amber-border)]"
                  : toast.tone === "error"
                    ? "border-[var(--accent-rose-border)]"
                    : "border-[var(--accent-cyan-border)]"
            }`}
          >
            {toast.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-emerald-text)]" />
            ) : toast.tone === "warning" ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-amber-text)]" />
            ) : toast.tone === "error" ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-rose-text)]" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--accent-cyan-text)]" />
            )}
            <span className="text-[var(--ink-primary)]">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-1 rounded p-1 text-[var(--ink-subtle)] hover:text-[var(--ink-primary)]"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error("useStore must be used inside <StoreProviders>");
  }
  return ctx;
}
