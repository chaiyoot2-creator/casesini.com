export type DraftPaymentProvider = "paysolutions" | "paypal";
export type DraftPaySolutionsChannel =
  | "promptpay"
  | "full"
  | "installment"
  | "truewallet";

export interface CheckoutFormDraft {
  name: string;
  email: string;
  phone: string;
  countryCode: string;
  line1: string;
  line2: string;
  district: string;
  province: string;
  postalCode: string;
  provider?: DraftPaymentProvider;
  channel?: DraftPaySolutionsChannel;
}

interface StoredDraftEnvelope {
  v: 1;
  expiresAt: number;
  draft: CheckoutFormDraft;
}

const SESSION_KEY = "casesini_checkout_draft_v1";
const LOCAL_KEY = "casesini_checkout_saved_v1";

const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const LOCAL_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function safeReadEnvelope(
  storage: Storage | undefined,
  key: string
): CheckoutFormDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraftEnvelope>;
    if (
      parsed?.v !== 1 ||
      typeof parsed.expiresAt !== "number" ||
      !parsed.draft ||
      typeof parsed.draft !== "object"
    ) {
      storage.removeItem(key);
      return null;
    }
    if (Date.now() > parsed.expiresAt) {
      storage.removeItem(key);
      return null;
    }
    const d = parsed.draft;
    return {
      name: typeof d.name === "string" ? d.name : "",
      email: typeof d.email === "string" ? d.email : "",
      phone: typeof d.phone === "string" ? d.phone : "",
      countryCode:
        typeof d.countryCode === "string" && d.countryCode.trim()
          ? d.countryCode
          : "TH",
      line1: typeof d.line1 === "string" ? d.line1 : "",
      line2: typeof d.line2 === "string" ? d.line2 : "",
      district: typeof d.district === "string" ? d.district : "",
      province: typeof d.province === "string" ? d.province : "",
      postalCode: typeof d.postalCode === "string" ? d.postalCode : "",
      provider:
        d.provider === "paypal" || d.provider === "paysolutions"
          ? d.provider
          : undefined,
      channel:
        d.channel === "promptpay" ||
        d.channel === "full" ||
        d.channel === "installment" ||
        d.channel === "truewallet"
          ? d.channel
          : undefined,
    };
  } catch {
    return null;
  }
}

export function hasAnyDraftContent(draft: CheckoutFormDraft): boolean {
  return Boolean(
    draft.name.trim() ||
      draft.email.trim() ||
      draft.phone.trim() ||
      draft.line1.trim() ||
      draft.line2.trim() ||
      draft.district.trim() ||
      draft.province.trim() ||
      draft.postalCode.trim()
  );
}

/**
 * Loads checkout form draft:
 * 1) Active-tab sessionStorage first (ephemeral 2-hour draft)
 * 2) Opt-in localStorage fallback (30-day "Remember on this device")
 */
export function loadCheckoutDraft(): {
  draft: CheckoutFormDraft | null;
  rememberedInLocal: boolean;
} {
  if (typeof window === "undefined") {
    return { draft: null, rememberedInLocal: false };
  }
  const localDraft = safeReadEnvelope(window.localStorage, LOCAL_KEY);
  const sessionDraft = safeReadEnvelope(window.sessionStorage, SESSION_KEY);

  if (sessionDraft && hasAnyDraftContent(sessionDraft)) {
    return {
      draft: sessionDraft,
      rememberedInLocal: Boolean(localDraft),
    };
  }
  if (localDraft && hasAnyDraftContent(localDraft)) {
    return {
      draft: localDraft,
      rememberedInLocal: true,
    };
  }
  return { draft: null, rememberedInLocal: Boolean(localDraft) };
}

/**
 * Always persists an ephemeral 2-hour draft to sessionStorage while typing
 * (auto-cleared on tab close). Persists to localStorage ONLY when user opts in.
 */
export function saveCheckoutDraft(
  draft: CheckoutFormDraft,
  rememberOnDevice: boolean
): void {
  if (typeof window === "undefined") return;
  try {
    if (hasAnyDraftContent(draft)) {
      const sessionEnv: StoredDraftEnvelope = {
        v: 1,
        expiresAt: Date.now() + SESSION_TTL_MS,
        draft,
      };
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionEnv));
    } else {
      window.sessionStorage.removeItem(SESSION_KEY);
    }

    if (rememberOnDevice && hasAnyDraftContent(draft)) {
      const localEnv: StoredDraftEnvelope = {
        v: 1,
        expiresAt: Date.now() + LOCAL_TTL_MS,
        draft,
      };
      window.localStorage.setItem(LOCAL_KEY, JSON.stringify(localEnv));
    } else if (!rememberOnDevice) {
      window.localStorage.removeItem(LOCAL_KEY);
    }
  } catch {
    // Ignore storage quota or private-mode security errors
  }
}

export function clearCheckoutDraft(options?: { keepRemembered?: boolean }): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
    if (!options?.keepRemembered) {
      window.localStorage.removeItem(LOCAL_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}
