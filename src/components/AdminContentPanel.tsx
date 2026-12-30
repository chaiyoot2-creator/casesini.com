"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  Globe,
  Loader2,
  Newspaper,
  Palette,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Rss,
  Send,
  Settings2,
  Share2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { SIMPLIFIED_QUICK_LINKS } from "@/lib/content/simplified-links";
import {
  AdminArticleEditorModal,
  type AdminArticleDto,
  type ProductOptionItem,
} from "./AdminArticleEditorModal";
import { PRODUCT_CATEGORIES } from "./types";
import type { ProductCategory } from "@/db/schema";

interface NewsItemDto {
  id: string;
  source_id: string | null;
  source_name: string;
  category: ProductCategory;
  title: string;
  url: string;
  summary: string | null;
  image_url: string | null;
  published_at: string | null;
  status: "new" | "drafted" | "dismissed";
  article_id: string | null;
}

interface NewsSourceDto {
  id: string;
  name: string;
  category: ProductCategory;
  feed_url: string;
  site_url: string;
  trust_tier: "tier1" | "tier2";
  is_enabled: boolean;
  last_fetched_at: string | null;
  last_error: string | null;
}

interface ChannelStatusDto {
  id: "facebook_page" | "webhook" | "globalgpt_ai";
  is_enabled: boolean;
  page_url: string | null;
  page_id: string | null;
  webhook_url: string | null;
  default_hashtags: string | null;
  has_token: boolean;
  masked_token: string | null;
  credential_source: "db" | "env" | "none";
  last_tested_at: string | null;
  last_test_status: string | null;
}

interface ContentCounts {
  total: number;
  draft: number;
  scheduled: number;
  published: number;
  archived: number;
  social_scheduled: number;
  social_published: number;
  social_failed: number;
}

interface AdminContentPanelProps {
  products: ProductOptionItem[];
  onToast: (msg: string, type?: "success" | "error" | "info") => void;
}

type SubTab = "articles" | "radar" | "channels";

function formatBangkokDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function AdminContentPanel({ products, onToast }: AdminContentPanelProps) {
  const t = useTranslations("contentStudio");
  const tCat = useTranslations("categories");
  const locale = useLocale() as "th" | "en";

  const [subTab, setSubTab] = useState<SubTab>("articles");
  const [loading, setLoading] = useState(true);

  // Articles state
  const [counts, setCounts] = useState<ContentCounts>({
    total: 0,
    draft: 0,
    scheduled: 0,
    published: 0,
    archived: 0,
    social_scheduled: 0,
    social_published: 0,
    social_failed: 0,
  });
  const [articles, setArticles] = useState<AdminArticleDto[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [catFilter, setCatFilter] = useState("all");
  const [editingArticle, setEditingArticle] = useState<AdminArticleDto | null>(
    null
  );
  const [runningCron, setRunningCron] = useState(false);

  // News Radar state
  const [newsItems, setNewsItems] = useState<NewsItemDto[]>([]);
  const [newsSources, setNewsSources] = useState<NewsSourceDto[]>([]);
  const [radarCategory, setRadarCategory] = useState("all");
  const [fetchingNews, setFetchingNews] = useState(false);
  const [draftingNewsId, setDraftingNewsId] = useState<string | null>(null);
  const [showSourcesMgr, setShowSourcesMgr] = useState(false);
  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [newSourceCat, setNewSourceCat] = useState<ProductCategory>("mini-pc");

  // Channels state
  const [channels, setChannels] = useState<ChannelStatusDto[]>([]);
  const [fbEnabled, setFbEnabled] = useState(false);
  const [fbPageUrl, setFbPageUrl] = useState("https://www.facebook.com/casesini");
  const [fbPageId, setFbPageId] = useState("");
  const [fbTokenInput, setFbTokenInput] = useState("");
  const [fbHashtags, setFbHashtags] = useState(
    "#CASESINI #MiniPC #LocalAI #EdgeAI #TechNews"
  );
  const [whEnabled, setWhEnabled] = useState(false);
  const [whUrl, setWhUrl] = useState("");
  const [whSecretInput, setWhSecretInput] = useState("");
  const [ggEnabled, setGgEnabled] = useState(false);
  const [ggBaseUrl, setGgBaseUrl] = useState("https://api.glbgpt.com/v1");
  const [ggApiKeyInput, setGgApiKeyInput] = useState("");
  const [ggChatModel, setGgChatModel] = useState("gpt-5.4-mini");
  const [ggImageModel, setGgImageModel] = useState("gpt-image-2.5");
  const [ggChatModels, setGgChatModels] = useState<string[]>([]);
  const [ggImageModels, setGgImageModels] = useState<string[]>([]);
  const [geminiEnvConfigured, setGeminiEnvConfigured] = useState(false);
  const [savingChannel, setSavingChannel] = useState<string | null>(null);
  const [testingChannel, setTestingChannel] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState<"articles" | "products" | null>(
    null
  );

  const loadArticles = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (catFilter !== "all") params.set("category", catFilter);
    const res = await fetch(`/api/admin/content/articles?${params.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.counts) setCounts(data.counts);
    if (Array.isArray(data.articles)) setArticles(data.articles);
  }, [statusFilter, catFilter]);

  const loadRadar = useCallback(async () => {
    const params = new URLSearchParams({ limit: "40" });
    if (radarCategory !== "all") params.set("category", radarCategory);
    const [newsRes, srcRes] = await Promise.all([
      fetch(`/api/admin/content/news?${params.toString()}`, {
        cache: "no-store",
      }),
      fetch("/api/admin/content/sources", { cache: "no-store" }),
    ]);
    if (newsRes.ok) {
      const d = await newsRes.json();
      if (Array.isArray(d.items)) setNewsItems(d.items);
    }
    if (srcRes.ok) {
      const d = await srcRes.json();
      if (Array.isArray(d.sources)) setNewsSources(d.sources);
    }
  }, [radarCategory]);

  const loadChannels = useCallback(async () => {
    const res = await fetch("/api/admin/content/channels", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const list: ChannelStatusDto[] = Array.isArray(data.channels)
      ? data.channels
      : [];
    setChannels(list);
    const fb = list.find((c) => c.id === "facebook_page");
    if (fb) {
      setFbEnabled(fb.is_enabled);
      setFbPageUrl(fb.page_url || "https://www.facebook.com/casesini");
      setFbPageId(fb.page_id || "");
      setFbHashtags(
        fb.default_hashtags || "#CASESINI #MiniPC #LocalAI #EdgeAI #TechNews"
      );
    }
    const wh = list.find((c) => c.id === "webhook");
    if (wh) {
      setWhEnabled(wh.is_enabled);
      setWhUrl(wh.webhook_url || "");
    }
    const gg = list.find((c) => c.id === "globalgpt_ai");
    if (gg) {
      setGgEnabled(gg.is_enabled);
      setGgBaseUrl(gg.page_url || "https://api.glbgpt.com/v1");
      setGgChatModel(gg.page_id || "gpt-5.4-mini");
      setGgImageModel(gg.default_hashtags || "gpt-image-2.5");
    }
    setGeminiEnvConfigured(Boolean(data.gemini_configured));
  }, []);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      const aParams = new URLSearchParams();
      if (statusFilter !== "all") aParams.set("status", statusFilter);
      if (catFilter !== "all") aParams.set("category", catFilter);

      const nParams = new URLSearchParams({ limit: "40" });
      if (radarCategory !== "all") nParams.set("category", radarCategory);

      const [artRes, newsRes, srcRes, chRes] = await Promise.all([
        fetch(`/api/admin/content/articles?${aParams.toString()}`, {
          cache: "no-store",
        }),
        fetch(`/api/admin/content/news?${nParams.toString()}`, {
          cache: "no-store",
        }),
        fetch("/api/admin/content/sources", { cache: "no-store" }),
        fetch("/api/admin/content/channels", { cache: "no-store" }),
      ]);
      if (!active) return;

      if (artRes.ok) {
        const d = await artRes.json();
        if (d.counts) setCounts(d.counts);
        if (Array.isArray(d.articles)) setArticles(d.articles);
      }
      if (newsRes.ok) {
        const d = await newsRes.json();
        if (Array.isArray(d.items)) setNewsItems(d.items);
      }
      if (srcRes.ok) {
        const d = await srcRes.json();
        if (Array.isArray(d.sources)) setNewsSources(d.sources);
      }
      if (chRes.ok) {
        const d = await chRes.json();
        const list: ChannelStatusDto[] = Array.isArray(d.channels)
          ? d.channels
          : [];
        setChannels(list);
        const fb = list.find((c) => c.id === "facebook_page");
        if (fb) {
          setFbEnabled(fb.is_enabled);
          setFbPageUrl(fb.page_url || "https://www.facebook.com/casesini");
          setFbPageId(fb.page_id || "");
          setFbHashtags(
            fb.default_hashtags || "#CASESINI #MiniPC #LocalAI #EdgeAI #TechNews"
          );
        }
        const wh = list.find((c) => c.id === "webhook");
        if (wh) {
          setWhEnabled(wh.is_enabled);
          setWhUrl(wh.webhook_url || "");
        }
        const gg = list.find((c) => c.id === "globalgpt_ai");
        if (gg) {
          setGgEnabled(gg.is_enabled);
          setGgBaseUrl(gg.page_url || "https://api.glbgpt.com/v1");
          setGgChatModel(gg.page_id || "gpt-4o-mini");
          setGgImageModel(gg.default_hashtags || "gpt-image-2.5");
        }
        setGeminiEnvConfigured(Boolean(d.gemini_configured));
      }
      if (active) setLoading(false);
    }

    void loadInitial();
    return () => {
      active = false;
    };
  }, [statusFilter, catFilter, radarCategory]);

  const handleRunCronNow = async () => {
    setRunningCron(true);
    try {
      const res = await fetch("/api/cron/publish-scheduled", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cron run failed");
      onToast(
        locale === "th"
          ? `รันคิวแล้ว: เผยแพร่เว็บ ${data.articles_published?.length ?? 0}, โพสต์โซเชียล ${data.jobs_published?.length ?? 0}, พลาด ${data.jobs_failed?.length ?? 0}`
          : `Queue ran: ${data.articles_published?.length ?? 0} web, ${data.jobs_published?.length ?? 0} social, ${data.jobs_failed?.length ?? 0} failed`,
        "success"
      );
      await loadArticles();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed", "error");
    } finally {
      setRunningCron(false);
    }
  };

  const handleCreateBlankArticle = async () => {
    try {
      const res = await fetch("/api/admin/content/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: catFilter !== "all" ? catFilter : "mini-pc",
          article_type: "news_seo",
          status: "draft",
          th_content: {
            title: "บทความ SEO ใหม่ — แก้ไขหัวข้อที่นี่",
            metaTitle: "บทความ SEO ใหม่",
            metaDescription: "สรุปข้อมูลข่าวสารและคู่มือเลือกซื้อฮาร์ดแวร์ AI ล่าสุดจาก CASESINI",
            tag: "ข่าวฮาร์ดแวร์ AI",
            readingTime: "อ่าน 3 นาที",
            directAnswer:
              "สรุปประเด็นสำคัญใน 40–60 คำ เพื่อให้ผู้อ่านและ AI Search เข้าใจคำตอบทันที",
            sections: [
              {
                heading: "1. ประเด็นสำคัญ",
                body: "เขียนรายละเอียดเนื้อหาที่นี่...",
                bullets: ["จุดเด่นที่ 1", "จุดเด่นที่ 2"],
              },
            ],
            faqs: [],
          },
          en_content: {
            title: "New SEO Article — Edit Title Here",
            metaTitle: "New SEO Article",
            metaDescription:
              "Latest AI & Mini PC hardware news and practical buyer insights from CASESINI.",
            tag: "AI Hardware News",
            readingTime: "3 min read",
            directAnswer:
              "Concise 40–60 word direct takeaway for human readers and AI answer engines.",
            sections: [
              {
                heading: "1. Key Highlights",
                body: "Write article details here...",
                bullets: ["Highlight 1", "Highlight 2"],
              },
            ],
            faqs: [],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Create failed");
      await loadArticles();
      setEditingArticle(data.article);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Create failed", "error");
    }
  };

  const handleDeleteArticle = async (id: string) => {
    if (
      !window.confirm(
        locale === "th"
          ? "ยืนยันลบบทความนี้และคิวโพสต์ที่ผูกอยู่?"
          : "Delete this article and its scheduled social jobs?"
      )
    ) {
      return;
    }
    const res = await fetch(`/api/admin/content/articles/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onToast(locale === "th" ? "ลบบทความแล้ว" : "Article deleted", "info");
      await loadArticles();
    }
  };

  const handleFetchNews = async () => {
    setFetchingNews(true);
    try {
      const res = await fetch("/api/admin/content/news/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          radarCategory !== "all" ? { category: radarCategory } : {}
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fetch failed");
      onToast(
        locale === "th"
          ? `ตรวจ ${data.sources_checked} แหล่งข่าว — พบข่าวใหม่ ${data.items_inserted} รายการ`
          : `Checked ${data.sources_checked} sources — ${data.items_inserted} new headlines`,
        "success"
      );
      await loadRadar();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Fetch failed", "error");
    } finally {
      setFetchingNews(false);
    }
  };

  const handleCreateDraftFromNews = async (newsId: string) => {
    setDraftingNewsId(newsId);
    try {
      const res = await fetch(`/api/admin/content/news/${newsId}/draft`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Draft creation failed");
      const generatorLabel =
        data.generator === "globalgpt"
          ? `GlobalGPT${data.ai_model ? ` (${data.ai_model})` : ""}`
          : data.generator === "gemini"
            ? "Gemini"
            : locale === "th"
              ? "โหมดแปลเริ่มต้น"
              : "Starter Translator";
      onToast(
        locale === "th"
          ? `สร้างร่างบทความ SEO ด้วย ${generatorLabel} เรียบร้อยแล้ว`
          : `SEO article draft created via ${generatorLabel}!`,
        "success"
      );
      await Promise.all([loadArticles(), loadRadar()]);
      if (data.article) {
        setEditingArticle({
          ...data.article,
          social_jobs: data.facebook_job ? [data.facebook_job] : [],
        });
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Draft failed", "error");
    } finally {
      setDraftingNewsId(null);
    }
  };

  const handleDismissNews = async (newsId: string) => {
    await fetch("/api/admin/content/news", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: newsId, status: "dismissed" }),
    });
    await loadRadar();
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceName.trim() || !newSourceUrl.trim()) return;
    try {
      const res = await fetch("/api/admin/content/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSourceName.trim(),
          category: newSourceCat,
          feed_url: newSourceUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add source");
      setNewSourceName("");
      setNewSourceUrl("");
      onToast(
        locale === "th" ? "เพิ่มแหล่งข่าว RSS แล้ว" : "RSS source added",
        "success"
      );
      await loadRadar();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const handleToggleSource = async (src: NewsSourceDto) => {
    await fetch(`/api/admin/content/sources/${src.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_enabled: !src.is_enabled }),
    });
    await loadRadar();
  };

  const handleSaveChannel = async (
    channelId: "facebook_page" | "webhook" | "globalgpt_ai"
  ) => {
    setSavingChannel(channelId);
    try {
      const payload =
        channelId === "facebook_page"
          ? {
              id: "facebook_page",
              is_enabled: fbEnabled,
              page_url: fbPageUrl.trim() || "https://www.facebook.com/casesini",
              page_id: fbPageId.trim() || null,
              token: fbTokenInput.trim() || undefined,
              default_hashtags: fbHashtags.trim() || null,
            }
          : channelId === "globalgpt_ai"
            ? {
                id: "globalgpt_ai",
                is_enabled: ggEnabled,
                page_url: ggBaseUrl.trim() || "https://api.glbgpt.com/v1",
                page_id: ggChatModel.trim() || "gpt-5.4-mini",
                default_hashtags: ggImageModel.trim() || "gpt-image-2.5",
                token: ggApiKeyInput.trim() || undefined,
              }
            : {
                id: "webhook",
                is_enabled: whEnabled,
                webhook_url: whUrl.trim() || null,
                token: whSecretInput.trim() || undefined,
              };

      const res = await fetch("/api/admin/content/channels", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      if (channelId === "facebook_page") setFbTokenInput("");
      if (channelId === "webhook") setWhSecretInput("");
      if (channelId === "globalgpt_ai") setGgApiKeyInput("");
      onToast(
        locale === "th"
          ? "บันทึกการตั้งค่าช่องทางเรียบร้อยแล้ว"
          : "Channel settings saved",
        "success"
      );
      await loadChannels();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSavingChannel(null);
    }
  };

  const handleTestChannel = async (
    channelId: "facebook_page" | "webhook" | "globalgpt_ai"
  ) => {
    setTestingChannel(channelId);
    try {
      const res = await fetch("/api/admin/content/channels/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: channelId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Connection test failed");
      }
      if (channelId === "globalgpt_ai" && data.models) {
        if (Array.isArray(data.models.chat)) setGgChatModels(data.models.chat);
        if (Array.isArray(data.models.image)) setGgImageModels(data.models.image);
      }
      onToast(
        channelId === "facebook_page"
          ? `เชื่อมต่อเพจสำเร็จ: ${data.page_name ?? data.page_id}`
          : channelId === "globalgpt_ai"
            ? `เชื่อมต่อ GlobalGPT สำเร็จ: ${data.message ?? "OK"}`
            : `Webhook ตอบกลับ HTTP ${data.status}`,
        "success"
      );
      await loadChannels();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Test failed", "error");
      await loadChannels();
    } finally {
      setTestingChannel(null);
    }
  };

  const handleExportSimplifiedCsv = async (scope: "articles" | "products") => {
    setExportingCsv(scope);
    try {
      const res = await fetch(
        `/api/admin/content/simplified-export?scope=${scope}&locale=${locale}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Export failed (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      const cd = res.headers.get("content-disposition") || "";
      const match = /filename="([^"]+)"/.exec(cd);
      const filename =
        match?.[1] || `casesini-simplified-${scope}-${locale}.csv`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      onToast(
        locale === "th"
          ? `ดาวน์โหลดไฟล์ ${filename} เรียบร้อยแล้ว นำเข้าได้ที่ Simplified → Bulk Import Posts`
          : `Downloaded ${filename} — ready for Simplified Bulk Import Posts.`,
        "success"
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Export failed", "error");
    } finally {
      setExportingCsv(null);
    }
  };

  const fbChannelMeta = channels.find((c) => c.id === "facebook_page");
  const whChannelMeta = channels.find((c) => c.id === "webhook");
  const ggChannelMeta = channels.find((c) => c.id === "globalgpt_ai");
  const globalGptReady = Boolean(ggEnabled && ggChannelMeta?.has_token);

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs */}
      <div className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
              {t("heading")}
            </h2>
            <p className="thai-copy mt-1 text-xs text-[var(--ink-muted)]">
              {t("subtitle")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRunCronNow}
              disabled={runningCron}
              className="btn-secondary inline-flex items-center gap-1.5 text-xs"
            >
              {runningCron ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{runningCron ? t("runningCron") : t("runCronBtn")}</span>
            </button>
            <button
              type="button"
              onClick={handleCreateBlankArticle}
              className="btn-primary inline-flex items-center gap-1.5 text-xs"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>{t("newArticleBtn")}</span>
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="surface-elevated rounded-xl p-3">
            <div className="text-[11px] text-[var(--ink-subtle)]">{t("kpiTotal")}</div>
            <div className="mono-num mt-1 text-xl font-bold text-[var(--ink-primary)]">
              {counts.total}
            </div>
          </div>
          <div className="surface-elevated rounded-xl p-3">
            <div className="text-[11px] text-[var(--ink-subtle)]">{t("kpiDraft")}</div>
            <div className="mono-num mt-1 text-xl font-bold text-[var(--accent-amber-text)]">
              {counts.draft}
            </div>
          </div>
          <div className="surface-elevated rounded-xl p-3">
            <div className="text-[11px] text-[var(--ink-subtle)]">
              {t("kpiScheduled")}
            </div>
            <div className="mono-num mt-1 text-xl font-bold text-[var(--accent-cyan-text)]">
              {counts.scheduled}
            </div>
          </div>
          <div className="surface-elevated rounded-xl p-3">
            <div className="text-[11px] text-[var(--ink-subtle)]">
              {t("kpiPublished")}
            </div>
            <div className="mono-num mt-1 text-xl font-bold text-[var(--accent-emerald-text)]">
              {counts.published}
            </div>
          </div>
          <div className="surface-elevated rounded-xl p-3">
            <div className="text-[11px] text-[var(--ink-subtle)]">
              {t("kpiSocialQueue")}
            </div>
            <div className="mono-num mt-1 text-xl font-bold text-[var(--ink-primary)]">
              {counts.social_scheduled} /{" "}
              <span className={counts.social_failed > 0 ? "text-red-500" : ""}>
                {counts.social_failed}
              </span>
            </div>
          </div>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex flex-wrap gap-2 pt-1">
          {(
            [
              { id: "articles", label: t("subTabArticles"), Icon: Newspaper },
              { id: "radar", label: t("subTabRadar"), Icon: Radio },
              { id: "channels", label: t("subTabChannels"), Icon: Settings2 },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                subTab === id
                  ? "border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="surface-card flex items-center justify-center gap-2 rounded-2xl p-10 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading...</span>
        </div>
      ) : null}

      {/* SUB-TAB 1: ARTICLES & SCHEDULE */}
      {!loading && subTab === "articles" ? (
        <div className="surface-card overflow-hidden rounded-2xl">
          <div className="hairline-bottom flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="input-lab text-xs"
              >
                <option value="all">{t("allStatuses")}</option>
                <option value="draft">{t("statusDraft")}</option>
                <option value="scheduled">{t("statusScheduled")}</option>
                <option value="published">{t("statusPublished")}</option>
                <option value="archived">{t("statusArchived")}</option>
              </select>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="input-lab text-xs"
              >
                <option value="all">{tCat("all")}</option>
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {tCat(c)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={loadArticles}
              className="btn-secondary inline-flex items-center gap-1.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="divide-y divide-[var(--border-hairline)]">
            {articles.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--ink-muted)]">
                {locale === "th"
                  ? "ยังไม่มีบทความในเงื่อนไขนี้ — กด 'เรดาร์ข่าวเด่น' เพื่อดึงข่าวหรือสร้างบทความใหม่ได้เลย"
                  : "No articles match this filter yet."}
              </div>
            ) : (
              articles.map((art) => {
                const fbJob = art.social_jobs.find(
                  (j) => j.platform === "facebook_page"
                );
                return (
                  <div
                    key={art.id}
                    className="flex flex-col gap-3 p-4 hover:bg-[var(--bg-elevated)]/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      {art.cover_image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={art.cover_image_url}
                          alt={art.th_content.title}
                          className="h-14 w-24 shrink-0 rounded-lg border border-[var(--border-hairline)] object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[10px] text-[var(--ink-subtle)]">
                          NO COVER
                        </div>
                      )}

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="badge-spec">{tCat(art.category)}</span>
                          <span
                            className={
                              art.status === "published"
                                ? "badge-verified"
                                : art.status === "scheduled"
                                  ? "badge-mcp"
                                  : "badge-preorder"
                            }
                          >
                            <Globe className="h-3 w-3" />
                            {art.status}
                          </span>
                          {fbJob ? (
                            <span
                              className={
                                fbJob.status === "published"
                                  ? "badge-verified"
                                  : fbJob.status === "failed"
                                    ? "badge-danger"
                                    : fbJob.status === "scheduled"
                                      ? "badge-mcp"
                                      : "badge-spec"
                              }
                            >
                              FB: {fbJob.status}
                            </span>
                          ) : null}
                        </div>

                        <div className="font-display text-sm font-bold leading-snug text-[var(--ink-primary)]">
                          {locale === "th"
                            ? art.th_content.title
                            : art.en_content.title}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-subtle)]">
                          <span className="mono-num">/{art.slug}</span>
                          {art.status === "scheduled" && art.scheduled_at ? (
                            <span className="inline-flex items-center gap-1 text-[var(--accent-cyan-text)]">
                              <CalendarClock className="h-3 w-3" />
                              Web: {formatBangkokDateTime(art.scheduled_at)}
                            </span>
                          ) : null}
                          {fbJob?.status === "scheduled" && fbJob.scheduled_at ? (
                            <span className="inline-flex items-center gap-1 text-[var(--accent-amber-text)]">
                              <CalendarClock className="h-3 w-3" />
                              FB: {formatBangkokDateTime(fbJob.scheduled_at)}
                            </span>
                          ) : null}
                          {fbJob?.external_post_url ? (
                            <a
                              href={fbJob.external_post_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[var(--accent-cyan-text)] hover:underline"
                            >
                              <span>FB Post</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {art.status === "published" ? (
                        <a
                          href={`/${locale}/guides/${art.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setEditingArticle(art)}
                        className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{t("openEditorBtn")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteArticle(art.id)}
                        className="rounded-lg border border-[var(--border-hairline)] p-2 text-[var(--ink-muted)] hover:text-red-500"
                        title={t("deleteBtn")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {/* SUB-TAB 2: TRUSTED NEWS RADAR */}
      {!loading && subTab === "radar" ? (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setRadarCategory("all")}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    radarCategory === "all"
                      ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                      : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
                  }`}
                >
                  {tCat("all")}
                </button>
                {PRODUCT_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setRadarCategory(c)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      radarCategory === c
                        ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                        : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {tCat(c)}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={
                    globalGptReady
                      ? "badge-verified inline-flex items-center gap-1"
                      : "badge-spec inline-flex items-center gap-1"
                  }
                >
                  <Sparkles className="h-3 w-3" />
                  {globalGptReady
                    ? `GlobalGPT: ${ggChatModel}`
                    : geminiEnvConfigured
                      ? "AI: Gemini (.env)"
                      : "AI: Starter Translator"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowSourcesMgr((p) => !p)}
                  className="btn-secondary inline-flex items-center gap-1.5 text-xs"
                >
                  <Rss className="h-3.5 w-3.5" />
                  <span>RSS ({newsSources.length})</span>
                </button>
                <button
                  type="button"
                  disabled={fetchingNews}
                  onClick={handleFetchNews}
                  className="btn-primary inline-flex items-center gap-1.5 text-xs"
                >
                  {fetchingNews ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {fetchingNews ? t("fetchingNews") : t("fetchNewsBtn")}
                  </span>
                </button>
              </div>
            </div>

            {showSourcesMgr ? (
              <div className="space-y-3 border-t border-[var(--border-hairline)] pt-3">
                <div className="text-xs font-bold text-[var(--ink-primary)]">
                  {t("sourcesManagerTitle")}
                </div>
                <form
                  onSubmit={handleAddSource}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    value={newSourceName}
                    onChange={(e) => setNewSourceName(e.target.value)}
                    placeholder="Source name (e.g. AnandTech)"
                    className="input-lab text-xs sm:col-span-3"
                    required
                  />
                  <select
                    value={newSourceCat}
                    onChange={(e) =>
                      setNewSourceCat(e.target.value as ProductCategory)
                    }
                    className="input-lab text-xs sm:col-span-3"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {tCat(c)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="url"
                    value={newSourceUrl}
                    onChange={(e) => setNewSourceUrl(e.target.value)}
                    placeholder="https://example.com/feed/"
                    className="input-lab text-xs sm:col-span-4"
                    required
                  />
                  <button
                    type="submit"
                    className="btn-secondary inline-flex items-center justify-center gap-1 text-xs sm:col-span-2"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t("addSourceBtn")}</span>
                  </button>
                </form>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {newsSources.map((src) => (
                    <div
                      key={src.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-xs"
                    >
                      <label className="flex min-w-0 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={src.is_enabled}
                          onChange={() => handleToggleSource(src)}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[var(--ink-primary)]">
                            {src.name}
                          </div>
                          <div className="truncate text-[10px] text-[var(--ink-subtle)]">
                            {tCat(src.category)}
                            {src.last_error ? ` · Err: ${src.last_error}` : ""}
                          </div>
                        </div>
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {newsItems.filter((i) => i.status !== "dismissed").length === 0 ? (
              <div className="surface-card col-span-full rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
                {locale === "th"
                  ? "กดปุ่ม 'ดึงข่าวล่าสุด' ด้านบนเพื่อดึงหัวข้อข่าวเด่นจากแหล่ง Tech น่าเชื่อถือได้เลยครับ"
                  : "Click 'Fetch Latest News' above to pull fresh headlines from trusted tech sources."}
              </div>
            ) : (
              newsItems
                .filter((i) => i.status !== "dismissed")
                .map((item) => (
                  <div
                    key={item.id}
                    className="surface-card flex flex-col justify-between gap-3 rounded-2xl p-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <span className="badge-spec">{tCat(item.category)}</span>
                          <span className="font-semibold text-[var(--accent-cyan-text)]">
                            {item.source_name}
                          </span>
                        </div>
                        <span className="text-[var(--ink-subtle)]">
                          {formatBangkokDateTime(item.published_at)}
                        </span>
                      </div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-display block text-sm font-bold leading-snug text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)] hover:underline"
                      >
                        {item.title}
                      </a>
                      {item.summary ? (
                        <p className="line-clamp-3 text-xs leading-relaxed text-[var(--ink-muted)]">
                          {item.summary}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {item.status === "drafted" ? (
                        <span className="badge-verified inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          Drafted
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={draftingNewsId === item.id}
                          onClick={() => handleCreateDraftFromNews(item.id)}
                          className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                        >
                          {draftingNewsId === item.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FilePlus2 className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {draftingNewsId === item.id
                              ? t("creatingDraft")
                              : t("createDraftBtn")}
                          </span>
                        </button>
                      )}

                      <div className="flex items-center gap-2">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[var(--ink-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDismissNews(item.id)}
                          className="text-xs text-[var(--ink-subtle)] hover:text-red-500"
                        >
                          {t("dismissNewsBtn")}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      ) : null}

      {/* SUB-TAB 3: PUBLISHING CHANNELS */}
      {!loading && subTab === "channels" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Facebook Page */}
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[var(--ink-primary)]">
                  {t("facebookPublishHeading")}
                </h3>
                <a
                  href={fbPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[var(--accent-cyan-text)] hover:underline"
                >
                  <span>{fbPageUrl}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={fbEnabled}
                  onChange={(e) => setFbEnabled(e.target.checked)}
                />
                <span>{fbEnabled ? "ON" : "OFF"}</span>
              </label>
            </div>

            {fbChannelMeta ? (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="badge-spec">
                  Source: {fbChannelMeta.credential_source.toUpperCase()}
                </span>
                <span className="badge-spec">
                  Token:{" "}
                  {fbChannelMeta.has_token
                    ? fbChannelMeta.masked_token
                    : "Not set"}
                </span>
                {fbChannelMeta.last_test_status ? (
                  <span className="text-[var(--ink-muted)]">
                    {fbChannelMeta.last_test_status}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-3">
              <div>
                <label className="field-label">Facebook Page URL</label>
                <input
                  type="url"
                  value={fbPageUrl}
                  onChange={(e) => setFbPageUrl(e.target.value)}
                  className="input-lab w-full text-xs"
                />
              </div>
              <div>
                <label className="field-label">Meta Page ID</label>
                <input
                  type="text"
                  value={fbPageId}
                  onChange={(e) => setFbPageId(e.target.value)}
                  placeholder="e.g. 123456789012345"
                  className="input-lab mono-num w-full text-xs"
                />
              </div>
              <div>
                <label className="field-label">
                  Page Access Token (Write-only · AES-256-GCM Encrypted)
                </label>
                <input
                  type="password"
                  value={fbTokenInput}
                  onChange={(e) => setFbTokenInput(e.target.value)}
                  placeholder={
                    fbChannelMeta?.has_token
                      ? `Stored (${fbChannelMeta.masked_token}) — leave blank to keep`
                      : "Paste long-lived Page Access Token..."
                  }
                  className="input-lab w-full text-xs"
                />
              </div>
              <div>
                <label className="field-label">Default Hashtags</label>
                <input
                  type="text"
                  value={fbHashtags}
                  onChange={(e) => setFbHashtags(e.target.value)}
                  className="input-lab w-full text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={savingChannel === "facebook_page"}
                onClick={() => handleSaveChannel("facebook_page")}
                className="btn-primary inline-flex items-center gap-1.5 text-xs"
              >
                {savingChannel === "facebook_page" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                <span>{t("saveChannelBtn")}</span>
              </button>
              <button
                type="button"
                disabled={testingChannel === "facebook_page"}
                onClick={() => handleTestChannel("facebook_page")}
                className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              >
                {testingChannel === "facebook_page" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{t("testConnectionBtn")}</span>
              </button>
            </div>
          </div>

          {/* Webhook Bridge */}
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[var(--ink-primary)]">
                  {t("webhookPublishHeading")}
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  {locale === "th"
                    ? "ส่ง JSON พร้อมลายเซ็น HMAC ไปยัง Make.com / n8n / Zapier เพื่อกระจายโพสต์หลายช่องทาง"
                    : "Send signed HMAC JSON payloads to Make.com / n8n / Zapier for multi-channel fan-out."}
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={whEnabled}
                  onChange={(e) => setWhEnabled(e.target.checked)}
                />
                <span>{whEnabled ? "ON" : "OFF"}</span>
              </label>
            </div>

            {whChannelMeta ? (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="badge-spec">
                  Source: {whChannelMeta.credential_source.toUpperCase()}
                </span>
                <span className="badge-spec">
                  Secret:{" "}
                  {whChannelMeta.has_token
                    ? whChannelMeta.masked_token
                    : "None"}
                </span>
                {whChannelMeta.last_test_status ? (
                  <span className="text-[var(--ink-muted)]">
                    {whChannelMeta.last_test_status}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-3">
              <div>
                <label className="field-label">Webhook Endpoint URL</label>
                <input
                  type="url"
                  value={whUrl}
                  onChange={(e) => setWhUrl(e.target.value)}
                  placeholder="https://hook.eu2.make.com/..."
                  className="input-lab w-full text-xs"
                />
              </div>
              <div>
                <label className="field-label">
                  Signing Secret (Optional · X-CASESINI-Signature)
                </label>
                <input
                  type="password"
                  value={whSecretInput}
                  onChange={(e) => setWhSecretInput(e.target.value)}
                  placeholder={
                    whChannelMeta?.has_token
                      ? `Stored (${whChannelMeta.masked_token}) — leave blank to keep`
                      : "Optional HMAC secret..."
                  }
                  className="input-lab w-full text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={savingChannel === "webhook"}
                onClick={() => handleSaveChannel("webhook")}
                className="btn-primary inline-flex items-center gap-1.5 text-xs"
              >
                {savingChannel === "webhook" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                <span>{t("saveChannelBtn")}</span>
              </button>
              <button
                type="button"
                disabled={testingChannel === "webhook"}
                onClick={() => handleTestChannel("webhook")}
                className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              >
                {testingChannel === "webhook" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{t("testConnectionBtn")}</span>
              </button>
            </div>
          </div>

          {/* GlobalGPT AI Content Engine */}
          <div className="surface-card rounded-2xl p-5 space-y-4 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-display inline-flex items-center gap-2 text-base font-bold text-[var(--ink-primary)]">
                  <Sparkles className="h-4 w-4 text-[var(--accent-amber-text)]" />
                  <span>{t("globalGptHeading")}</span>
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {t("globalGptSubtitle")}
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={ggEnabled}
                  onChange={(e) => setGgEnabled(e.target.checked)}
                />
                <span>{ggEnabled ? "ON" : "OFF"}</span>
              </label>
            </div>

            {ggChannelMeta ? (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="badge-spec">
                  Source: {ggChannelMeta.credential_source.toUpperCase()}
                </span>
                <span className="badge-spec">
                  Key:{" "}
                  {ggChannelMeta.has_token
                    ? ggChannelMeta.masked_token
                    : "Not set"}
                </span>
                {ggChannelMeta.last_test_status ? (
                  <span className="text-[var(--ink-muted)]">
                    {ggChannelMeta.last_test_status}
                  </span>
                ) : null}
              </div>
            ) : null}

            {ggChannelMeta?.has_token && !ggEnabled ? (
              <div className="rounded-xl border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-amber-text)]">
                {locale === "th"
                  ? "ใส่ API Key แล้ว แต่ยังปิดสวิตช์ ON อยู่ — ติ๊ก ON ด้านบนขวาแล้วกดบันทึกการตั้งค่าเพื่อเปิดใช้งาน AI"
                  : "API key is saved, but the toggle is still OFF — check ON above and click Save Settings to activate AI."}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="field-label">Base URL (HTTPS)</label>
                <input
                  type="url"
                  value={ggBaseUrl}
                  onChange={(e) => setGgBaseUrl(e.target.value)}
                  placeholder="https://api.glbgpt.com/v1"
                  className="input-lab mono-num w-full text-xs"
                />
              </div>
              <div>
                <label className="field-label">
                  API Key (Write-only · AES-256-GCM Encrypted)
                </label>
                <input
                  type="password"
                  value={ggApiKeyInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setGgApiKeyInput(val);
                    if (!ggChannelMeta?.has_token && val.trim().length > 0 && !ggEnabled) {
                      setGgEnabled(true);
                    }
                  }}
                  placeholder={
                    ggChannelMeta?.has_token
                      ? `Stored (${ggChannelMeta.masked_token}) — leave blank to keep`
                      : "Paste sk-glb-... API key"
                  }
                  className="input-lab mono-num w-full text-xs"
                />
              </div>
              <div>
                <label className="field-label">
                  Chat Model (Articles & Captions)
                </label>
                <input
                  type="text"
                  list="globalgpt-chat-models"
                  value={ggChatModel}
                  onChange={(e) => setGgChatModel(e.target.value)}
                  placeholder="gpt-5.4-mini"
                  className="input-lab mono-num w-full text-xs"
                />
                <datalist id="globalgpt-chat-models">
                  {(ggChatModels.length > 0
                    ? ggChatModels
                    : [
                        "gpt-5.4-mini",
                        "gemini-3.8-flash",
                        "gpt-4o",
                        "claude-sonnet-5",
                        "deepseek-v4.1-flash",
                      ]
                  ).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="field-label">
                  Image Model (On-demand 16:9 Cover)
                </label>
                <input
                  type="text"
                  list="globalgpt-image-models"
                  value={ggImageModel}
                  onChange={(e) => setGgImageModel(e.target.value)}
                  placeholder="gpt-image-2.5"
                  className="input-lab mono-num w-full text-xs"
                />
                <datalist id="globalgpt-image-models">
                  {(ggImageModels.length > 0
                    ? ggImageModels
                    : [
                        "gpt-image-2.5",
                        "nano-banana-2.1",
                        "flux-pro-1.1",
                        "seedream-5-0-flash",
                      ]
                  ).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={savingChannel === "globalgpt_ai"}
                onClick={() => handleSaveChannel("globalgpt_ai")}
                className="btn-primary inline-flex items-center gap-1.5 text-xs"
              >
                {savingChannel === "globalgpt_ai" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                <span>{t("saveChannelBtn")}</span>
              </button>
              <button
                type="button"
                disabled={testingChannel === "globalgpt_ai"}
                onClick={() => handleTestChannel("globalgpt_ai")}
                className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              >
                {testingChannel === "globalgpt_ai" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{t("testConnectionBtn")}</span>
              </button>
            </div>
          </div>

          {/* Simplified Social Studio (Quick-Launch + Bulk CSV Export + MCP) */}
          <div className="surface-card rounded-2xl p-5 space-y-4 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-base font-bold text-[var(--ink-primary)]">
                    {t("simplifiedHeading")}
                  </h3>
                  <span className="badge-mcp">MCP Ready</span>
                  <span className="badge-preorder">Tag: CASESINI</span>
                  <span className="badge-verified">Zero-Leak CSV</span>
                </div>
                <p className="thai-copy text-xs text-[var(--ink-muted)]">
                  {t("simplifiedSubtitle")}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={SIMPLIFIED_QUICK_LINKS.socialPlanner}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              >
                <Share2 className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
                <span>{t("simplifiedOpenPlannerBtn")}</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
              <a
                href={SIMPLIFIED_QUICK_LINKS.brandBook}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              >
                <Palette className="h-3.5 w-3.5 text-[var(--accent-amber-text)]" />
                <span>{t("simplifiedOpenBrandBookBtn")}</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
              <a
                href={SIMPLIFIED_QUICK_LINKS.socialAccounts}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              >
                <Settings2 className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                <span>{t("simplifiedOpenAccountsBtn")}</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
              <button
                type="button"
                disabled={exportingCsv !== null}
                onClick={() => handleExportSimplifiedCsv("articles")}
                className="btn-primary inline-flex items-center gap-1.5 text-xs"
              >
                {exportingCsv === "articles" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {exportingCsv === "articles"
                    ? t("simplifiedExporting")
                    : t("simplifiedExportArticlesBtn")}
                </span>
              </button>
              <button
                type="button"
                disabled={exportingCsv !== null}
                onClick={() => handleExportSimplifiedCsv("products")}
                className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              >
                {exportingCsv === "products" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {exportingCsv === "products"
                    ? t("simplifiedExporting")
                    : t("simplifiedExportProductsBtn")}
                </span>
              </button>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
              {t("simplifiedMcpHint")}
            </div>
          </div>
        </div>
      ) : null}

      {/* Article Reader / Editor / Scheduler Modal */}
      {editingArticle ? (
        <AdminArticleEditorModal
          key={editingArticle.id}
          article={editingArticle}
          products={products}
          webhookEnabled={whEnabled}
          globalGptEnabled={globalGptReady}
          defaultHashtags={fbHashtags}
          onClose={() => setEditingArticle(null)}
          onSaved={loadArticles}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
}
