"use client";

import React, { useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarClock,
  Check,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  ImageIcon,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { PRODUCT_CATEGORIES } from "./types";
import type {
  ArticleLocalizedContent,
  ArticleSection,
  ArticleSourceRef,
  ArticleStatus,
  ArticleType,
  FacebookPostFormat,
  ProductCategory,
  SocialJobStatus,
  SocialPlatform,
} from "@/db/schema";

export interface AdminSocialJobDto {
  id: string;
  article_id: string;
  platform: SocialPlatform;
  post_format: FacebookPostFormat;
  sync_with_article: boolean;
  status: SocialJobStatus;
  caption: string;
  link_url: string | null;
  image_url: string | null;
  scheduled_at: string | null;
  published_at: string | null;
  external_post_id: string | null;
  external_post_url: string | null;
  attempt_count: number;
  last_error: string | null;
}

export interface AdminArticleDto {
  id: string;
  slug: string;
  article_type: ArticleType;
  category: ProductCategory;
  status: ArticleStatus;
  cover_image_url: string | null;
  cover_image_alt_th: string | null;
  cover_image_alt_en: string | null;
  th_content: ArticleLocalizedContent;
  en_content: ArticleLocalizedContent;
  related_product_slugs: string[];
  related_categories: string[];
  source_references: ArticleSourceRef[];
  scheduled_at: string | null;
  published_at: string | null;
  auto_indexnow: boolean;
  indexnow_pinged_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  social_jobs: AdminSocialJobDto[];
}

export interface ProductOptionItem {
  slug: string;
  title: string;
  category: string;
}

interface AdminArticleEditorModalProps {
  article: AdminArticleDto;
  products: ProductOptionItem[];
  webhookEnabled: boolean;
  globalGptEnabled?: boolean;
  defaultHashtags: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onToast: (msg: string, type?: "success" | "error" | "info") => void;
}

/**
 * Converts a UTC ISO string into YYYY-MM-DDTHH:mm formatted in Asia/Bangkok (UTC+7)
 * for native <input type="datetime-local">.
 */
export function isoToBangkokInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const bkkMs = d.getTime() + 7 * 60 * 60 * 1000;
  const bkk = new Date(bkkMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${bkk.getUTCFullYear()}-${pad(bkk.getUTCMonth() + 1)}-${pad(bkk.getUTCDate())}T${pad(bkk.getUTCHours())}:${pad(bkk.getUTCMinutes())}`;
}

/**
 * Converts a YYYY-MM-DDTHH:mm input value interpreted as Asia/Bangkok (UTC+7) to UTC ISO string.
 */
export function bangkokInputToIso(val: string): string | null {
  if (!val || !val.trim()) return null;
  const d = new Date(`${val.trim()}:00+07:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

type ModalTab = "preview" | "content" | "media" | "schedule";

export function AdminArticleEditorModal({
  article,
  products,
  webhookEnabled,
  globalGptEnabled = false,
  defaultHashtags,
  onClose,
  onSaved,
  onToast,
}: AdminArticleEditorModalProps) {
  const t = useTranslations("contentStudio");
  const tCat = useTranslations("categories");
  const locale = useLocale() as "th" | "en";

  const [activeTab, setActiveTab] = useState<ModalTab>("preview");
  const [previewLang, setPreviewLang] = useState<"th" | "en">("th");
  const [editLang, setEditLang] = useState<"th" | "en">("th");

  // Article core fields
  const [slug, setSlug] = useState(article.slug);
  const [category, setCategory] = useState<ProductCategory>(article.category);
  const [articleType, setArticleType] = useState<ArticleType>(article.article_type);
  const [status, setStatus] = useState<ArticleStatus>(article.status);
  const [autoIndexNow, setAutoIndexNow] = useState<boolean>(article.auto_indexnow);
  const [webScheduleBkk, setWebScheduleBkk] = useState<string>(
    isoToBangkokInput(article.scheduled_at)
  );

  // Media
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(
    article.cover_image_url
  );
  const [coverAltTh, setCoverAltTh] = useState(
    article.cover_image_alt_th ?? article.th_content.title
  );
  const [coverAltEn, setCoverAltEn] = useState(
    article.cover_image_alt_en ?? article.en_content.title
  );
  const [seoFileHint, setSeoFileHint] = useState(`${article.slug}-cover`);
  const [remoteImgUrl, setRemoteImgUrl] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);

  // Bilingual content
  const [thContent, setThContent] = useState<ArticleLocalizedContent>(
    article.th_content
  );
  const [enContent, setEnContent] = useState<ArticleLocalizedContent>(
    article.en_content
  );
  const [relatedSlugs, setRelatedSlugs] = useState<string[]>(
    article.related_product_slugs ?? []
  );
  const [sources, setSources] = useState<ArticleSourceRef[]>(
    article.source_references ?? []
  );

  // Facebook Job state
  const existingFbJob = useMemo(
    () => article.social_jobs.find((j) => j.platform === "facebook_page") ?? null,
    [article.social_jobs]
  );
  const [fbEnabled, setFbEnabled] = useState<boolean>(
    existingFbJob
      ? existingFbJob.status === "scheduled" ||
          existingFbJob.status === "published" ||
          existingFbJob.status === "failed"
      : false
  );
  const [fbFormat, setFbFormat] = useState<FacebookPostFormat>(
    existingFbJob?.post_format ?? "photo"
  );
  const [fbSyncWithWeb, setFbSyncWithWeb] = useState<boolean>(
    existingFbJob?.sync_with_article ?? true
  );
  const [fbScheduleBkk, setFbScheduleBkk] = useState<string>(
    isoToBangkokInput(existingFbJob?.scheduled_at ?? article.scheduled_at)
  );
  const [fbCaption, setFbCaption] = useState<string>(
    existingFbJob?.caption ??
      `🔥 ${article.th_content.title}\n\n${article.th_content.directAnswer}\n\nอ่านฉบับเต็มที่: https://casesini.com/th/guides/${article.slug}\n\n${defaultHashtags}`
  );

  // Optional Webhook Job state
  const existingWhJob = useMemo(
    () => article.social_jobs.find((j) => j.platform === "webhook") ?? null,
    [article.social_jobs]
  );
  const [whEnabled, setWhEnabled] = useState<boolean>(
    existingWhJob
      ? existingWhJob.status === "scheduled" || existingWhJob.status === "published"
      : false
  );

  const [publishSocialNow, setPublishSocialNow] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const [publishingNow, setPublishingNow] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [aiInstruction, setAiInstruction] = useState("");
  const [enhancingAi, setEnhancingAi] = useState(false);
  const [aiCoverPrompt, setAiCoverPrompt] = useState(
    `Clean editorial tech photography inspired by "${(article.en_content.title || article.th_content.title).replace(/["'`]/g, "").slice(0, 120)}", featuring modern minimalist hardware on a clean engineer desk. Soft studio rim lighting, subtle amber and cool cyan reflections, shallow depth of field, 16:9 widescreen hero banner. No text, no letters, no watermark, no logos.`
  );
  const [generatingCover, setGeneratingCover] = useState(false);

  const activeEditContent = editLang === "th" ? thContent : enContent;
  const setActiveEditContent = (
    updater: (prev: ArticleLocalizedContent) => ArticleLocalizedContent
  ) => {
    if (editLang === "th") {
      setThContent(updater);
    } else {
      setEnContent(updater);
    }
  };

  const previewContent = previewLang === "th" ? thContent : enContent;
  const previewAlt =
    previewLang === "th"
      ? coverAltTh || thContent.title
      : coverAltEn || enContent.title;

  const handleUploadCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (seoFileHint.trim()) {
        fd.append("filename_hint", seoFileHint.trim());
      }
      const res = await fetch("/api/admin/media", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setCoverImageUrl(data.url);
      onToast(
        locale === "th" ? "อัปโหลดรูปปกเรียบร้อยแล้ว" : "Cover image uploaded",
        "success"
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Upload failed", "error");
    } finally {
      setUploadingMedia(false);
      if (coverFileInputRef.current) coverFileInputRef.current.value = "";
    }
  };

  const handleMirrorCoverUrl = async () => {
    if (!remoteImgUrl.trim()) return;
    setUploadingMedia(true);
    try {
      const res = await fetch("/api/admin/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: remoteImgUrl.trim(),
          filename_hint: seoFileHint.trim() || `${slug}-cover`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to mirror image");
      setCoverImageUrl(data.url);
      setRemoteImgUrl("");
      onToast(
        locale === "th" ? "ดึงรูปภาพจาก URL สำเร็จ" : "Cover image imported",
        "success"
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Mirror failed", "error");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAutoCaption = () => {
    const url = `https://casesini.com/th/guides/${slug}`;
    setFbCaption(
      `🔥 ${thContent.title}\n\n${thContent.directAnswer}\n\nอ่านบทความและเช็กสเปกฉบับเต็มได้ที่: ${url}\n\n${defaultHashtags}`
    );
  };

  const handleAiEnhance = async () => {
    setEnhancingAi(true);
    try {
      const res = await fetch(
        `/api/admin/content/articles/${article.id}/ai-enhance`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instruction: aiInstruction.trim() || undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI enhance failed");
      if (data.article?.th_content) setThContent(data.article.th_content);
      if (data.article?.en_content) setEnContent(data.article.en_content);
      if (data.article?.cover_image_alt_th) {
        setCoverAltTh(data.article.cover_image_alt_th);
      }
      if (data.article?.cover_image_alt_en) {
        setCoverAltEn(data.article.cover_image_alt_en);
      }
      if (data.facebook_job?.caption) {
        setFbCaption(data.facebook_job.caption);
      }
      onToast(
        locale === "th"
          ? `เกลาบทความ SEO & แคปชันด้วย ${data.model ?? "GlobalGPT"} เรียบร้อยแล้ว`
          : `Enhanced SEO copy & caption via ${data.model ?? "GlobalGPT"}`,
        "success"
      );
      await onSaved();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "AI enhance failed", "error");
    } finally {
      setEnhancingAi(false);
    }
  };

  const handleGenerateAiCover = async () => {
    setGeneratingCover(true);
    try {
      const res = await fetch(
        `/api/admin/content/articles/${article.id}/ai-cover`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: aiCoverPrompt.trim() || undefined,
            filename_hint: seoFileHint.trim() || `${slug}-ai-cover`,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI cover generation failed");
      if (data.url) setCoverImageUrl(data.url);
      if (data.cover_image_alt_th && !coverAltTh.trim()) {
        setCoverAltTh(data.cover_image_alt_th);
      }
      if (data.cover_image_alt_en && !coverAltEn.trim()) {
        setCoverAltEn(data.cover_image_alt_en);
      }
      onToast(
        locale === "th"
          ? `สร้างรูปปก 16:9 ด้วย ${data.model ?? "GlobalGPT"} สำเร็จแล้ว`
          : `Generated 16:9 cover via ${data.model ?? "GlobalGPT"}`,
        "success"
      );
      await onSaved();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "AI cover generation failed",
        "error"
      );
    } finally {
      setGeneratingCover(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const scheduledIso =
        status === "scheduled" ? bangkokInputToIso(webScheduleBkk) : null;
      if (status === "scheduled" && !scheduledIso) {
        onToast(
          locale === "th"
            ? "กรุณาระบุวัน-เวลาสำหรับตั้งเวลาเผยแพร่หน้าเว็บ"
            : "Please select a publish date and time",
          "error"
        );
        setSaving(false);
        return;
      }

      const fbScheduledIso = fbSyncWithWeb
        ? scheduledIso
        : bangkokInputToIso(fbScheduleBkk);

      const fbAlreadyPublished = existingFbJob?.status === "published";
      const socialJobsPayload: Array<Record<string, unknown>> = [];

      if (!fbAlreadyPublished) {
        const effectiveFbSchedule =
          fbScheduledIso ??
          (fbEnabled && status === "published" ? new Date().toISOString() : null);
        socialJobsPayload.push({
          platform: "facebook_page",
          enabled: fbEnabled,
          post_format: fbFormat,
          sync_with_article:
            fbSyncWithWeb && status === "scheduled" ? true : false,
          status: fbEnabled && effectiveFbSchedule ? "scheduled" : "draft",
          caption: fbCaption.trim() || thContent.title,
          image_url: coverImageUrl,
          scheduled_at: effectiveFbSchedule,
        });
      }

      if ((webhookEnabled || existingWhJob) && existingWhJob?.status !== "published") {
        socialJobsPayload.push({
          platform: "webhook",
          enabled: whEnabled,
          post_format: fbFormat,
          sync_with_article: true,
          status: whEnabled && scheduledIso ? "scheduled" : "draft",
          caption: fbCaption.trim() || thContent.title,
          image_url: coverImageUrl,
          scheduled_at: scheduledIso,
        });
      }

      const res = await fetch(`/api/admin/content/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: slug.trim().toLowerCase(),
          category,
          article_type: articleType,
          status,
          cover_image_url: coverImageUrl,
          cover_image_alt_th: coverAltTh.trim() || thContent.title,
          cover_image_alt_en: coverAltEn.trim() || enContent.title,
          th_content: thContent,
          en_content: enContent,
          related_product_slugs: relatedSlugs,
          related_categories: [category],
          source_references: sources.filter((s) => s.url.trim() && s.title.trim()),
          scheduled_at: scheduledIso,
          auto_indexnow: autoIndexNow,
          social_jobs: socialJobsPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Save failed");
      }
      onToast(
        locale === "th"
          ? "บันทึกบทความและตารางเวลาเรียบร้อยแล้ว"
          : "Article & schedule saved",
        "success"
      );
      await onSaved();
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handlePublishNow = async () => {
    setPublishingNow(true);
    try {
      const publishSocialJobs: Array<Record<string, unknown>> = [];
      if (existingFbJob?.status !== "published") {
        publishSocialJobs.push({
          platform: "facebook_page",
          enabled: fbEnabled || publishSocialNow,
          post_format: fbFormat,
          sync_with_article: fbSyncWithWeb,
          status: "draft",
          caption: fbCaption.trim() || thContent.title,
          image_url: coverImageUrl,
        });
      }
      if ((webhookEnabled || existingWhJob) && existingWhJob?.status !== "published") {
        publishSocialJobs.push({
          platform: "webhook",
          enabled: whEnabled,
          post_format: fbFormat,
          sync_with_article: true,
          status: "draft",
          caption: fbCaption.trim() || thContent.title,
          image_url: coverImageUrl,
        });
      }

      // Save latest edits first as draft/current before publishing
      const saveRes = await fetch(`/api/admin/content/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: slug.trim().toLowerCase(),
          category,
          article_type: articleType,
          cover_image_url: coverImageUrl,
          cover_image_alt_th: coverAltTh.trim() || thContent.title,
          cover_image_alt_en: coverAltEn.trim() || enContent.title,
          th_content: thContent,
          en_content: enContent,
          related_product_slugs: relatedSlugs,
          related_categories: [category],
          source_references: sources.filter((s) => s.url.trim() && s.title.trim()),
          auto_indexnow: autoIndexNow,
          social_jobs: publishSocialJobs,
        }),
      });
      if (!saveRes.ok) {
        const errData = await saveRes.json().catch(() => ({}));
        throw new Error(errData.error || "Save failed before publish");
      }

      const res = await fetch(
        `/api/admin/content/articles/${article.id}/publish-now`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publish_social: publishSocialNow }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Publish failed");

      const fbRes = (data.social_results ?? []).find(
        (r: { platform: string }) => r.platform === "facebook_page"
      );
      if (fbRes && fbRes.outcome === "failed") {
        onToast(
          locale === "th"
            ? `เผยแพร่ลงหน้าเว็บสำเร็จแล้ว แต่ Facebook โพสต์ไม่สำเร็จ: ${fbRes.error}`
            : `Published to website, but Facebook failed: ${fbRes.error}`,
          "info"
        );
      } else {
        onToast(
          locale === "th"
            ? "เผยแพร่บทความเรียบร้อยแล้ว!"
            : "Article published live!",
          "success"
        );
      }
      await onSaved();
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Publish failed", "error");
    } finally {
      setPublishingNow(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    try {
      const res = await fetch(`/api/admin/content/jobs/${jobId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry" }),
      });
      if (!res.ok) throw new Error("Retry failed");
      await fetch("/api/cron/publish-scheduled", { method: "POST" });
      onToast(
        locale === "th" ? "ส่งคิวโพสต์ใหม่แล้ว" : "Retry triggered",
        "success"
      );
      await onSaved();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Retry failed", "error");
    } finally {
      setRetryingJobId(null);
    }
  };

  const updateSection = (idx: number, patch: Partial<ArticleSection>) => {
    setActiveEditContent((prev) => {
      const next = [...prev.sections];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, sections: next };
    });
  };

  const addSection = () => {
    setActiveEditContent((prev) => ({
      ...prev,
      sections: [
        ...prev.sections,
        { heading: "หัวข้อใหม่ / New Section", body: "", bullets: [] },
      ],
    }));
  };

  const removeSection = (idx: number) => {
    setActiveEditContent((prev) => ({
      ...prev,
      sections:
        prev.sections.length > 1
          ? prev.sections.filter((_, i) => i !== idx)
          : prev.sections,
    }));
  };

  const toggleRelatedProduct = (pSlug: string) => {
    setRelatedSlugs((prev) =>
      prev.includes(pSlug) ? prev.filter((s) => s !== pSlug) : [...prev, pSlug]
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6 backdrop-blur-xs">
      <div className="surface-card flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] shadow-2xl">
        {/* Header */}
        <div className="hairline-bottom flex items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display truncate text-lg font-bold text-[var(--ink-primary)]">
                {thContent.title || article.slug}
              </h2>
              <span className="badge-spec">{status}</span>
            </div>
            <p className="mono-num truncate text-xs text-[var(--ink-subtle)]">
              /{locale}/guides/{slug}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            aria-label={t("closeBtn")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="hairline-bottom flex gap-2 overflow-x-auto bg-[var(--bg-subtle)] px-5 py-2.5">
          {(
            [
              { id: "preview", label: t("modalTabPreview"), Icon: Eye },
              { id: "content", label: t("modalTabContent"), Icon: FileText },
              { id: "media", label: t("modalTabMedia"), Icon: ImageIcon },
              { id: "schedule", label: t("modalTabSchedule"), Icon: CalendarClock },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === id
                  ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* TAB 1: PREVIEW (Website + Facebook) */}
          {activeTab === "preview" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Website Article Preview */}
              <div className="space-y-4 lg:col-span-7">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-cyan-text)]">
                    <Globe className="h-3.5 w-3.5" />
                    {t("websitePublishHeading")}
                  </span>
                  <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewLang("th")}
                      className={`rounded-md px-2.5 py-1 font-semibold ${
                        previewLang === "th"
                          ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      ภาษาไทย
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewLang("en")}
                      className={`rounded-md px-2.5 py-1 font-semibold ${
                        previewLang === "en"
                          ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>

                <div className="surface-elevated rounded-2xl p-5 space-y-4">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="badge-spec">{previewContent.tag}</span>
                    <span className="text-[var(--ink-subtle)]">
                      {previewContent.readingTime}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-bold leading-snug text-[var(--ink-primary)]">
                    {previewContent.title}
                  </h3>
                  {coverImageUrl ? (
                    <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={coverImageUrl}
                        alt={previewAlt}
                        className="aspect-[16/9] w-full object-cover"
                      />
                    </div>
                  ) : globalGptEnabled ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--ink-muted)]">
                      <span>
                        {locale === "th"
                          ? "ยังไม่มีรูปปกบทความ"
                          : "No cover image yet"}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={generatingCover}
                          onClick={handleGenerateAiCover}
                          className="btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] disabled:opacity-50"
                        >
                          {generatingCover ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          <span>
                            {generatingCover
                              ? t("aiGeneratingCover")
                              : t("aiGenerateCoverBtn")}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("media")}
                          className="btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          {t("modalTabMedia")}
                        </button>
                      </div>
                    </div>
                  ) : null}
                  <div className="rounded-xl border border-[var(--accent-cyan-border)]/50 bg-[var(--bg-surface)] p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-cyan-text)]">
                      Direct Answer / สรุปคำตอบ
                    </div>
                    <p className="thai-copy mt-1 text-sm leading-relaxed text-[var(--ink-primary)]">
                      {previewContent.directAnswer}
                    </p>
                  </div>

                  {previewContent.sections.map((sec, idx) => (
                    <div key={idx} className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
                      <h4 className="font-display text-base font-bold text-[var(--ink-primary)]">
                        {sec.heading}
                      </h4>
                      <p className="thai-copy whitespace-pre-line text-xs leading-relaxed text-[var(--ink-muted)]">
                        {sec.body}
                      </p>
                      {sec.bullets && sec.bullets.length > 0 ? (
                        <ul className="space-y-1 pl-1">
                          {sec.bullets.map((b, bIdx) => (
                            <li
                              key={bIdx}
                              className="flex items-start gap-2 text-xs text-[var(--ink-primary)]"
                            >
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald-text)]" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>

              {/* Facebook Page Post Preview */}
              <div className="space-y-3 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--accent-amber-text)]">
                    {t("facebookPublishHeading")} — Preview ({fbFormat === "photo" ? "Photo" : "Link Card"})
                  </span>
                </div>
                <div className="surface-elevated overflow-hidden rounded-2xl border border-[var(--border-strong)]">
                  <div className="flex items-center gap-2.5 p-3.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-amber)] font-display text-xs font-bold text-black">
                      CSN
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[var(--ink-primary)]">
                        CASESINI
                      </div>
                      <div className="text-[11px] text-[var(--ink-subtle)]">
                        facebook.com/casesini ·{" "}
                        {fbScheduleBkk || webScheduleBkk || "Draft"}
                      </div>
                    </div>
                  </div>
                  <div className="thai-copy whitespace-pre-line px-3.5 pb-3 text-xs leading-relaxed text-[var(--ink-primary)]">
                    {fbCaption}
                  </div>
                  {coverImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={coverImageUrl}
                      alt={previewAlt}
                      className="aspect-[16/9] w-full border-t border-[var(--border-hairline)] object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[16/9] flex-col items-center justify-center gap-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 text-center text-xs text-[var(--ink-subtle)]">
                      <span>
                        {locale === "th"
                          ? "ยังไม่มีรูปปกบทความ"
                          : "No cover image yet"}
                      </span>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {globalGptEnabled ? (
                          <button
                            type="button"
                            disabled={generatingCover}
                            onClick={handleGenerateAiCover}
                            className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50"
                          >
                            {generatingCover ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {generatingCover
                                ? t("aiGeneratingCover")
                                : t("aiGenerateCoverBtn")}
                            </span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setActiveTab("media")}
                          className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          <span>{t("modalTabMedia")}</span>
                        </button>
                      </div>
                    </div>
                  )}
                  {fbFormat === "link" ? (
                    <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
                      <div className="text-[10px] uppercase text-[var(--ink-subtle)]">
                        casesini.com
                      </div>
                      <div className="text-xs font-bold text-[var(--ink-primary)]">
                        {thContent.title}
                      </div>
                      <div className="line-clamp-2 text-[11px] text-[var(--ink-muted)]">
                        {thContent.metaDescription}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 2: CONTENT & SEO */}
          {activeTab === "content" ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="field-label">SEO Slug</label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    className="input-lab mono-num w-full text-xs"
                  />
                </div>
                <div>
                  <label className="field-label">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ProductCategory)}
                    className="input-lab w-full text-xs"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {tCat(c)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Type</label>
                  <select
                    value={articleType}
                    onChange={(e) => setArticleType(e.target.value as ArticleType)}
                    className="input-lab w-full text-xs"
                  >
                    <option value="news_seo">News SEO</option>
                    <option value="buying_guide">Buying Guide</option>
                  </select>
                </div>
              </div>

              {/* GlobalGPT AI Polish Bar */}
              <div className="surface-elevated flex flex-col gap-2 rounded-xl border border-[var(--border-hairline)] p-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={aiInstruction}
                  onChange={(e) => setAiInstruction(e.target.value)}
                  placeholder={
                    locale === "th"
                      ? "คำสั่งเพิ่มเติมให้ AI (ไม่บังคับ) เช่น เน้นเทียบสเปกสำหรับสาย Homelab..."
                      : "Optional instruction for AI (e.g. emphasize homelab value)..."
                  }
                  className="input-lab flex-1 text-xs"
                />
                <button
                  type="button"
                  disabled={enhancingAi || !globalGptEnabled}
                  onClick={handleAiEnhance}
                  title={
                    globalGptEnabled
                      ? undefined
                      : locale === "th"
                        ? "กรุณาเปิดใช้งานและใส่คีย์ GlobalGPT ที่แท็บช่องทางโพสต์ก่อน"
                        : "Enable GlobalGPT in Publishing Channels first"
                  }
                  className="btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 text-xs disabled:opacity-50"
                >
                  {enhancingAi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {enhancingAi ? t("aiEnhancing") : t("aiEnhanceBtn")}
                  </span>
                </button>
              </div>

              {/* Language Switcher */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditLang("th")}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    editLang === "th"
                      ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                      : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
                  }`}
                >
                  ภาษาไทย (TH)
                </button>
                <button
                  type="button"
                  onClick={() => setEditLang("en")}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    editLang === "en"
                      ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                      : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
                  }`}
                >
                  English (EN)
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="field-label">Title ({editLang.toUpperCase()})</label>
                  <input
                    type="text"
                    value={activeEditContent.title}
                    onChange={(e) =>
                      setActiveEditContent((p) => ({ ...p, title: e.target.value }))
                    }
                    className="input-lab w-full text-sm"
                  />
                </div>
                <div>
                  <label className="field-label">
                    Meta Title ({activeEditContent.metaTitle.length}/55)
                  </label>
                  <input
                    type="text"
                    value={activeEditContent.metaTitle}
                    onChange={(e) =>
                      setActiveEditContent((p) => ({
                        ...p,
                        metaTitle: e.target.value,
                      }))
                    }
                    className="input-lab w-full text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="field-label">Tag</label>
                    <input
                      type="text"
                      value={activeEditContent.tag}
                      onChange={(e) =>
                        setActiveEditContent((p) => ({ ...p, tag: e.target.value }))
                      }
                      className="input-lab w-full text-xs"
                    />
                  </div>
                  <div>
                    <label className="field-label">Reading Time</label>
                    <input
                      type="text"
                      value={activeEditContent.readingTime}
                      onChange={(e) =>
                        setActiveEditContent((p) => ({
                          ...p,
                          readingTime: e.target.value,
                        }))
                      }
                      className="input-lab w-full text-xs"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="field-label">
                    Meta Description ({activeEditContent.metaDescription.length}/160)
                  </label>
                  <textarea
                    rows={2}
                    value={activeEditContent.metaDescription}
                    onChange={(e) =>
                      setActiveEditContent((p) => ({
                        ...p,
                        metaDescription: e.target.value,
                      }))
                    }
                    className="input-lab w-full text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="field-label">Direct Answer / สรุปคำตอบสั้น (40–60 คำ)</label>
                  <textarea
                    rows={3}
                    value={activeEditContent.directAnswer}
                    onChange={(e) =>
                      setActiveEditContent((p) => ({
                        ...p,
                        directAnswer: e.target.value,
                      }))
                    }
                    className="input-lab w-full text-xs"
                  />
                </div>
              </div>

              {/* Sections */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-subtle)]">
                    Sections ({activeEditContent.sections.length})
                  </span>
                  <button
                    type="button"
                    onClick={addSection}
                    className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Section</span>
                  </button>
                </div>
                {activeEditContent.sections.map((sec, idx) => (
                  <div
                    key={idx}
                    className="surface-elevated rounded-xl p-4 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={sec.heading}
                        onChange={(e) =>
                          updateSection(idx, { heading: e.target.value })
                        }
                        className="input-lab flex-1 text-xs font-semibold"
                        placeholder="Heading"
                      />
                      <button
                        type="button"
                        onClick={() => removeSection(idx)}
                        className="rounded-lg border border-[var(--border-hairline)] p-2 text-[var(--ink-muted)] hover:text-red-500"
                        title="Remove section"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={sec.body}
                      onChange={(e) => updateSection(idx, { body: e.target.value })}
                      className="input-lab w-full text-xs"
                      placeholder="Body paragraph..."
                    />
                    <textarea
                      rows={2}
                      value={(sec.bullets ?? []).join("\n")}
                      onChange={(e) =>
                        updateSection(idx, {
                          bullets: e.target.value
                            .split("\n")
                            .map((l) => l.trim())
                            .filter(Boolean),
                        })
                      }
                      className="input-lab w-full text-xs"
                      placeholder="Bullets (1 per line, optional)"
                    />
                  </div>
                ))}
              </div>

              {/* Related Products */}
              {products.length > 0 ? (
                <div className="space-y-2">
                  <label className="field-label">
                    Related CASESINI Products ({relatedSlugs.length})
                  </label>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {products.map((p) => {
                      const checked = relatedSlugs.includes(p.slug);
                      return (
                        <label
                          key={p.slug}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                            checked
                              ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRelatedProduct(p.slug)}
                          />
                          <span className="truncate text-[var(--ink-primary)]">
                            {p.title}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Source References */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="field-label">
                    Source References ({sources.length})
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSources((prev) => [
                        ...prev,
                        { publisher: "", title: "", url: "" },
                      ])
                    }
                    className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Source</span>
                  </button>
                </div>
                {sources.map((src, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2.5 sm:grid-cols-12"
                  >
                    <input
                      type="text"
                      value={src.publisher}
                      onChange={(e) =>
                        setSources((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, publisher: e.target.value } : s
                          )
                        )
                      }
                      placeholder="Publisher"
                      className="input-lab text-xs sm:col-span-3"
                    />
                    <input
                      type="text"
                      value={src.title}
                      onChange={(e) =>
                        setSources((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, title: e.target.value } : s
                          )
                        )
                      }
                      placeholder="Article title"
                      className="input-lab text-xs sm:col-span-4"
                    />
                    <input
                      type="url"
                      value={src.url}
                      onChange={(e) =>
                        setSources((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, url: e.target.value } : s
                          )
                        )
                      }
                      placeholder="https://..."
                      className="input-lab text-xs sm:col-span-4"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSources((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="flex items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-red-500 sm:col-span-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* TAB 3: MEDIA & ALT SEO */}
          {activeTab === "media" ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)]">
                    {coverImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={coverImageUrl}
                        alt={coverAltTh || thContent.title}
                        className="aspect-[16/9] w-full object-cover"
                      />
                    ) : (
                      <div className="flex aspect-[16/9] items-center justify-center text-xs text-[var(--ink-subtle)]">
                        {locale === "th" ? "ยังไม่ได้เลือกรูปปก" : "No cover image"}
                      </div>
                    )}
                  </div>
                  {coverImageUrl ? (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="mono-num truncate text-[var(--ink-subtle)]">
                        {coverImageUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCoverImageUrl(null)}
                        className="shrink-0 text-red-500 hover:underline"
                      >
                        {t("deleteBtn")}
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="field-label">SEO Filename Hint</label>
                    <input
                      type="text"
                      value={seoFileHint}
                      onChange={(e) => setSeoFileHint(e.target.value)}
                      className="input-lab mono-num w-full text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={coverFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={handleUploadCoverFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => coverFileInputRef.current?.click()}
                      className="btn-primary inline-flex items-center gap-1.5 text-xs"
                    >
                      {uploadingMedia ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {locale === "th"
                          ? "อัปโหลดรูปปกจากเครื่อง"
                          : "Upload Cover Image"}
                      </span>
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={remoteImgUrl}
                      onChange={(e) => setRemoteImgUrl(e.target.value)}
                      placeholder="https://... (Import from URL)"
                      className="input-lab flex-1 text-xs"
                    />
                    <button
                      type="button"
                      disabled={uploadingMedia || !remoteImgUrl.trim()}
                      onClick={handleMirrorCoverUrl}
                      className="btn-secondary inline-flex items-center gap-1 text-xs"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>URL</span>
                    </button>
                  </div>

                  <div>
                    <label className="field-label">Alt Text SEO (ภาษาไทย)</label>
                    <input
                      type="text"
                      value={coverAltTh}
                      onChange={(e) => setCoverAltTh(e.target.value)}
                      className="input-lab w-full text-xs"
                    />
                  </div>
                  <div>
                    <label className="field-label">Alt Text SEO (English)</label>
                    <input
                      type="text"
                      value={coverAltEn}
                      onChange={(e) => setCoverAltEn(e.target.value)}
                      className="input-lab w-full text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* GlobalGPT On-demand 16:9 Cover Generator */}
              <div className="surface-elevated space-y-2.5 rounded-xl border border-[var(--border-hairline)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="field-label inline-flex items-center gap-1.5 text-[var(--ink-primary)]">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent-amber-text)]" />
                    <span>{t("aiCoverPromptLabel")}</span>
                  </label>
                  <span className="text-[11px] text-[var(--ink-muted)]">
                    {t("aiCoverCreditHint")}
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={aiCoverPrompt}
                  onChange={(e) => setAiCoverPrompt(e.target.value)}
                  className="input-lab w-full text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {!globalGptEnabled ? (
                    <span className="text-[11px] text-[var(--accent-amber-text)]">
                      {locale === "th"
                        ? "เปิดใช้งาน GlobalGPT ในแท็บช่องทางโพสต์เพื่อใช้ปุ่มนี้"
                        : "Enable GlobalGPT in Publishing Channels to use this button."}
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    disabled={generatingCover || !globalGptEnabled}
                    onClick={handleGenerateAiCover}
                    className="btn-primary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
                  >
                    {generatingCover ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {generatingCover
                        ? t("aiGeneratingCover")
                        : t("aiGenerateCoverBtn")}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 4: SCHEDULE & MULTI-PLATFORM PUBLISH */}
          {activeTab === "schedule" ? (
            <div className="space-y-5">
              {/* Website Card */}
              <div className="surface-elevated rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-[var(--ink-primary)]">
                    1. {t("websitePublishHeading")}
                  </h3>
                  <span className="badge-spec">{status}</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="field-label">Status</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                      className="input-lab w-full text-xs"
                    >
                      <option value="draft">{t("statusDraft")}</option>
                      <option value="scheduled">{t("statusScheduled")}</option>
                      <option value="published">{t("statusPublished")}</option>
                      <option value="archived">{t("statusArchived")}</option>
                    </select>
                  </div>
                  {status === "scheduled" ? (
                    <div>
                      <label className="field-label">{t("scheduleTimeLabel")}</label>
                      <input
                        type="datetime-local"
                        value={webScheduleBkk}
                        onChange={(e) => setWebScheduleBkk(e.target.value)}
                        className="input-lab w-full text-xs"
                      />
                    </div>
                  ) : null}
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                  <input
                    type="checkbox"
                    checked={autoIndexNow}
                    onChange={(e) => setAutoIndexNow(e.target.checked)}
                  />
                  <span>Auto-ping IndexNow (Bing & ChatGPT Search) on publish</span>
                </label>
              </div>

              {/* Facebook Page Card */}
              <div className="surface-elevated rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={fbEnabled}
                      onChange={(e) => setFbEnabled(e.target.checked)}
                    />
                    <span className="font-display text-sm font-bold text-[var(--ink-primary)]">
                      2. {t("facebookPublishHeading")}
                    </span>
                  </label>
                  {existingFbJob ? (
                    <div className="flex items-center gap-2">
                      <span className="badge-spec">{existingFbJob.status}</span>
                      {existingFbJob.external_post_url ? (
                        <a
                          href={existingFbJob.external_post_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-cyan-text)] hover:underline"
                        >
                          <span>{t("viewLivePost")}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {existingFbJob?.last_error ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                    <span className="break-all">{existingFbJob.last_error}</span>
                    <button
                      type="button"
                      disabled={retryingJobId === existingFbJob.id}
                      onClick={() => handleRetryJob(existingFbJob.id)}
                      className="btn-secondary shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>{t("retryJobBtn")}</span>
                    </button>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="field-label">Post Format</label>
                    <select
                      value={fbFormat}
                      onChange={(e) =>
                        setFbFormat(e.target.value as FacebookPostFormat)
                      }
                      className="input-lab w-full text-xs"
                    >
                      <option value="photo">{t("postFormatPhoto")}</option>
                      <option value="link">{t("postFormatLink")}</option>
                    </select>
                  </div>

                  <div>
                    <label className="field-label">Schedule Timing</label>
                    <div className="flex gap-2 pt-1">
                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="radio"
                          checked={fbSyncWithWeb}
                          onChange={() => setFbSyncWithWeb(true)}
                        />
                        <span>{t("syncWithWebsite")}</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="radio"
                          checked={!fbSyncWithWeb}
                          onChange={() => setFbSyncWithWeb(false)}
                        />
                        <span>{t("customScheduleTime")}</span>
                      </label>
                    </div>
                  </div>
                </div>

                {!fbSyncWithWeb ? (
                  <div>
                    <label className="field-label">
                      Facebook {t("scheduleTimeLabel")}
                    </label>
                    <input
                      type="datetime-local"
                      value={fbScheduleBkk}
                      onChange={(e) => setFbScheduleBkk(e.target.value)}
                      className="input-lab w-full max-w-xs text-xs"
                    />
                  </div>
                ) : null}

                <div>
                  <div className="flex items-center justify-between">
                    <label className="field-label">
                      Facebook Caption ({fbCaption.length} chars)
                    </label>
                    <button
                      type="button"
                      onClick={handleAutoCaption}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-cyan-text)] hover:underline"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{t("generateCaptionBtn")}</span>
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={fbCaption}
                    onChange={(e) => setFbCaption(e.target.value)}
                    className="input-lab mt-1 w-full text-xs leading-relaxed"
                  />
                </div>
              </div>

              {/* Optional Webhook Card */}
              {webhookEnabled ? (
                <div className="surface-elevated rounded-xl p-4">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={whEnabled}
                      onChange={(e) => setWhEnabled(e.target.checked)}
                    />
                    <span className="font-display text-sm font-bold text-[var(--ink-primary)]">
                      3. {t("webhookPublishHeading")}
                    </span>
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Footer Actions */}
        <div className="hairline-top flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-subtle)] px-5 py-3.5">
          <label className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
            <input
              type="checkbox"
              checked={publishSocialNow}
              onChange={(e) => setPublishSocialNow(e.target.checked)}
            />
            <span>{t("publishSocialToo")}</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary text-xs"
            >
              {t("closeBtn")}
            </button>
            <button
              type="button"
              disabled={saving || publishingNow}
              onClick={handleSave}
              className="btn-secondary inline-flex items-center gap-1.5 text-xs"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>{saving ? t("saving") : t("saveBtn")}</span>
            </button>
            <button
              type="button"
              disabled={saving || publishingNow}
              onClick={handlePublishNow}
              className="btn-primary inline-flex items-center gap-1.5 text-xs"
            >
              {publishingNow ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>{t("publishNowBtn")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
