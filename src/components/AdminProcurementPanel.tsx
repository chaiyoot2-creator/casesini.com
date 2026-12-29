"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  Boxes,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Loader2,
  Lock,
  PackageCheck,
  ShoppingCart,
  Truck,
  X,
} from "lucide-react";
import { useStore } from "./StoreProviders";
import { PREORDER_STAGES } from "./types";
import type {
  FulfillmentStage,
  PreorderStage,
  ProcurementStatus,
  ShippingAddress,
  TransportMode,
} from "@/db/schema";

export interface DetailedProcurementItem {
  id: string;
  order_id: string;
  order_number: string;
  customer_name: string;
  qty: number;
  unit_source_price?: number;
  source_price_snapshot?: number;
  source_currency?: string;
  source_currency_snapshot?: string;
  sku?: string;
  supplier_sku_id?: string | null;
  source_url?: string | null;
  source_variant_name?: string | null;
  title_snapshot?: string;
  procurement_status: ProcurementStatus;
  supplier_po_ref: string | null;
  cn_tracking_number: string | null;
  actual_source_cost: number | null;
  procurement_note: string | null;
  bought_at: string | null;
  qc_passed_at: string | null;
  paid_at?: string;
}

export interface EnrichedProcurementGroup {
  key?: string;
  source_url?: string | null;
  supplier_sku_id?: string | null;
  source_variant_name?: string | null;
  sku?: string;
  title_snapshot?: string;
  qty_needed: number;
  unit_source_price?: number;
  est_source_total?: number;
  source_currency?: string;
  oldest_paid_at?: string;
  hours_waiting?: number;
  sla_level?: "normal" | "warn_24h" | "urgent_48h";
  bought_count?: number;
  issue_count?: number;
  order_ids?: string[];
  order_numbers?: string[];
  order_item_ids: string[];
  items?: DetailedProcurementItem[];
}

export interface ProcurementSummary {
  unpurchased_items: number;
  bought_unbatched_items: number;
  overdue_24h_orders: number;
  overdue_48h_orders: number;
  active_batches: number;
  overdue_eta_batches: number;
  issue_items: number;
  arrived_th_orders: number;
}

export interface ArrivedThOrder {
  id: string;
  order_number: string;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  shipping_address?: ShippingAddress | null;
  items?: Array<{ id: string; sku: string; title_snapshot: string; qty: number }>;
  payment_provider: string;
  payment_status: string;
  fulfillment_stage: FulfillmentStage;
  currency: "THB" | "USD";
  total_amount: string | number;
  tracking_number?: string | null;
  carrier?: string | null;
  batch_id?: string | null;
  created_at: string;
}

interface EnrichedBatchOrder {
  id: string;
  order_number: string;
  customer_name: string;
  fulfillment_stage: FulfillmentStage;
  payment_status: string;
  payment_provider: string;
  currency: "THB" | "USD";
  total_amount: number;
  tracking_number: string | null;
  carrier: string | null;
  items: DetailedProcurementItem[];
}

interface EnrichedBatch {
  id: string;
  batch_code: string;
  supplier_po_refs: string[];
  warehouse_code: string | null;
  shipping_agent: string | null;
  cn_master_tracking: string | null;
  transport_mode: TransportMode;
  carrier_person: string | null;
  flight_or_round: string | null;
  notes: string | null;
  stage: PreorderStage;
  eta_arrival_th: string | null;
  created_at: string;
  updated_at: string;
  order_count: number;
  item_count: number;
  qc_passed_count: number;
  bought_count: number;
  missing_po_count: number;
  issue_count: number;
  is_eta_overdue: boolean;
  orders: EnrichedBatchOrder[];
}

function defaultEtaPlusDays(days = 10): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function defaultBatchCode(): string {
  const d = new Date();
  const yr = d.getUTCFullYear();
  const start = new Date(Date.UTC(yr, 0, 1));
  const wk = Math.ceil(
    ((d.getTime() - start.getTime()) / 86_400_000 + start.getUTCDay() + 1) / 7
  );
  return `CSN-CN-${yr}W${String(wk).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function AdminProcurementPanel({
  onReloadAll,
  onOpenAdvanceOrder,
}: {
  onReloadAll: () => Promise<void>;
  onOpenAdvanceOrder: (order: ArrivedThOrder) => void;
}) {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tStages = useTranslations("stages");
  const { showToast } = useStore();

  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<EnrichedProcurementGroup[]>([]);
  const [summary, setSummary] = useState<ProcurementSummary | null>(null);
  const [arrivedTh, setArrivedTh] = useState<ArrivedThOrder[]>([]);
  const [batches, setBatches] = useState<EnrichedBatch[]>([]);

  // Selection & expanded state
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [expandedBatches, setExpandedBatches] = useState<Record<string, boolean>>({});
  const [batchFilter, setBatchFilter] = useState<"active" | "shipped" | "all">("active");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Create Batch Form
  const [batchCode, setBatchCode] = useState(defaultBatchCode);
  const [warehouseCode, setWarehouseCode] = useState("GZ-WH02");
  const [shippingAgent, setShippingAgent] = useState("J&T Cargo CN-TH");
  const [poRefs, setPoRefs] = useState("");
  const [masterTracking, setMasterTracking] = useState("");
  const [transportMode, setTransportMode] = useState<TransportMode>("hand_carry_air");
  const [carrierPerson, setCarrierPerson] = useState("");
  const [flightOrRound, setFlightOrRound] = useState("");
  const [etaArrival, setEtaArrival] = useState(() => defaultEtaPlusDays(10));
  const [batchNotes, setBatchNotes] = useState("");
  const [creatingBatch, setCreatingBatch] = useState(false);

  // Edit Procurement Item Modal
  const [editingItem, setEditingItem] = useState<DetailedProcurementItem | null>(null);
  const [itemStatus, setItemStatus] = useState<ProcurementStatus>("bought");
  const [itemPo, setItemPo] = useState("");
  const [itemCnTrack, setItemCnTrack] = useState("");
  const [itemActualCost, setItemActualCost] = useState("");
  const [itemNote, setItemNote] = useState("");
  const [savingItem, setSavingItem] = useState(false);

  // Edit Batch Metadata Modal
  const [editingBatch, setEditingBatch] = useState<EnrichedBatch | null>(null);
  const [ebWarehouse, setEbWarehouse] = useState("");
  const [ebAgent, setEbAgent] = useState("");
  const [ebTracking, setEbTracking] = useState("");
  const [ebTransportMode, setEbTransportMode] = useState<TransportMode>("hand_carry_air");
  const [ebCarrierPerson, setEbCarrierPerson] = useState("");
  const [ebFlightOrRound, setEbFlightOrRound] = useState("");
  const [ebEta, setEbEta] = useState("");
  const [ebPoRefs, setEbPoRefs] = useState("");
  const [ebNotes, setEbNotes] = useState("");
  const [savingBatch, setSavingBatch] = useState(false);

  // Advance Whole Batch Modal
  const [advancingBatch, setAdvancingBatch] = useState<EnrichedBatch | null>(null);
  const [advBatchStage, setAdvBatchStage] = useState<PreorderStage>("arrived_th");
  const [advBatchNoteTh, setAdvBatchNoteTh] = useState("");
  const [advBatchNoteEn, setAdvBatchNoteEn] = useState("");
  const [advBatchBusy, setAdvBatchBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pcRes, btRes] = await Promise.all([
        fetch("/api/admin/procurement"),
        fetch("/api/admin/batches"),
      ]);
      if (pcRes.ok) {
        const d = await pcRes.json();
        setGroups(d.groups ?? []);
        setSummary(d.summary ?? null);
        setArrivedTh(d.arrived_th_list ?? []);
      }
      if (btRes.ok) {
        const d = await btRes.json();
        setBatches(d.batches ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [pcRes, btRes] = await Promise.all([
          fetch("/api/admin/procurement"),
          fetch("/api/admin/batches"),
        ]);
        if (!active) return;
        if (pcRes.ok) {
          const d = await pcRes.json();
          setGroups(d.groups ?? []);
          setSummary(d.summary ?? null);
          setArrivedTh(d.arrived_th_list ?? []);
        }
        if (btRes.ok) {
          const d = await btRes.json();
          setBatches(d.batches ?? []);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  // All item IDs & selected stats
  const allPendingItemIds = useMemo(
    () => groups.flatMap((g) => g.order_item_ids),
    [groups]
  );

  const selectedStats = useMemo(() => {
    const selectedSet = new Set(selectedItemIds);
    const poSet = new Set<string>();
    const totalsByCurrency: Record<string, number> = {};
    let count = 0;

    for (const grp of groups) {
      for (const it of grp.items ?? []) {
        if (!selectedSet.has(it.id)) continue;
        count += 1;
        if (it.supplier_po_ref) poSet.add(it.supplier_po_ref);
        const cur = it.source_currency ?? grp.source_currency ?? "CNY";
        const unit = it.actual_source_cost ?? it.unit_source_price ?? grp.unit_source_price ?? 0;
        totalsByCurrency[cur] = (totalsByCurrency[cur] ?? 0) + unit * it.qty;
      }
    }
    return { count, poRefs: Array.from(poSet), totalsByCurrency };
  }, [groups, selectedItemIds]);

  const filteredBatches = useMemo(() => {
    if (batchFilter === "active") return batches.filter((b) => b.stage !== "delivered");
    if (batchFilter === "shipped") return batches.filter((b) => b.stage === "delivered");
    return batches;
  }, [batches, batchFilter]);

  const toggleGroupSelection = (ids: string[]) => {
    setSelectedItemIds((prev) => {
      const allSelected = ids.length > 0 && ids.every((id) => prev.includes(id));
      if (allSelected) return prev.filter((id) => !ids.includes(id));
      return Array.from(new Set([...prev, ...ids]));
    });
  };

  const toggleItemSelection = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (
      allPendingItemIds.length > 0 &&
      allPendingItemIds.every((id) => selectedItemIds.includes(id))
    ) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(allPendingItemIds);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore
    }
  };

  const statusBadgeClass = (status: ProcurementStatus) => {
    switch (status) {
      case "qc_passed":
        return "badge-verified";
      case "cn_shipped":
        return "badge-mcp";
      case "bought":
        return "badge-preorder";
      case "issue":
        return "badge-danger";
      default:
        return "badge-spec";
    }
  };

  const statusLabel = (status: ProcurementStatus) => {
    switch (status) {
      case "bought":
        return t("procStatusBought");
      case "cn_shipped":
        return t("procStatusCnShipped");
      case "qc_passed":
        return t("procStatusQcPassed");
      case "issue":
        return t("procStatusIssue");
      default:
        return t("procStatusPending");
    }
  };

  const openEditItem = (item: DetailedProcurementItem) => {
    setEditingItem(item);
    setItemStatus(
      item.procurement_status === "pending" ? "bought" : item.procurement_status
    );
    setItemPo(item.supplier_po_ref ?? "");
    setItemCnTrack(item.cn_tracking_number ?? "");
    setItemActualCost(
      item.actual_source_cost != null
        ? String(item.actual_source_cost)
        : ""
    );
    setItemNote(item.procurement_note ?? "");
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingItem(true);
    try {
      const res = await fetch(
        `/api/admin/procurement/items/${encodeURIComponent(editingItem.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            procurement_status: itemStatus,
            supplier_po_ref: itemPo.trim() || null,
            cn_tracking_number: itemCnTrack.trim() || null,
            actual_source_cost: itemActualCost.trim()
              ? Number(itemActualCost)
              : null,
            procurement_note: itemNote.trim() || null,
          }),
        }
      );
      if (!res.ok) {
        showToast(t("procSaveFailed"), "error");
        return;
      }
      showToast(t("procItemSaved"), "success");
      setEditingItem(null);
      await loadData();
    } finally {
      setSavingItem(false);
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchCode.trim() || selectedItemIds.length === 0) return;
    setCreatingBatch(true);
    try {
      const manualPos = poRefs
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const mergedPos = Array.from(new Set([...manualPos, ...selectedStats.poRefs]));

      const res = await fetch("/api/admin/batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batch_code: batchCode.trim(),
          warehouse_code: warehouseCode.trim() || undefined,
          shipping_agent: shippingAgent.trim() || undefined,
          cn_master_tracking: masterTracking.trim() || undefined,
          transport_mode: transportMode,
          carrier_person: carrierPerson.trim() || undefined,
          flight_or_round: flightOrRound.trim() || undefined,
          notes: batchNotes.trim() || undefined,
          supplier_po_refs: mergedPos,
          eta_arrival_th: etaArrival.trim() || undefined,
          order_item_ids: selectedItemIds,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d?.error || t("batchCreateFailed"), "error");
        return;
      }
      showToast(`${t("batchCreated")}: ${batchCode}`, "success");
      setSelectedItemIds([]);
      setPoRefs("");
      setMasterTracking("");
      setCarrierPerson("");
      setFlightOrRound("");
      setBatchNotes("");
      setBatchCode(defaultBatchCode());
      await Promise.all([loadData(), onReloadAll()]);
    } finally {
      setCreatingBatch(false);
    }
  };

  const openEditBatch = (batch: EnrichedBatch) => {
    setEditingBatch(batch);
    setEbWarehouse(batch.warehouse_code ?? "");
    setEbAgent(batch.shipping_agent ?? "");
    setEbTracking(batch.cn_master_tracking ?? "");
    setEbTransportMode(batch.transport_mode ?? "hand_carry_air");
    setEbCarrierPerson(batch.carrier_person ?? "");
    setEbFlightOrRound(batch.flight_or_round ?? "");
    setEbEta(batch.eta_arrival_th ?? "");
    setEbPoRefs((batch.supplier_po_refs ?? []).join(", "));
    setEbNotes(batch.notes ?? "");
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBatch) return;
    setSavingBatch(true);
    try {
      const res = await fetch(
        `/api/admin/batches/${encodeURIComponent(editingBatch.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            warehouse_code: ebWarehouse.trim() || null,
            shipping_agent: ebAgent.trim() || null,
            cn_master_tracking: ebTracking.trim() || null,
            transport_mode: ebTransportMode,
            carrier_person: ebCarrierPerson.trim() || null,
            flight_or_round: ebFlightOrRound.trim() || null,
            eta_arrival_th: ebEta.trim() || null,
            supplier_po_refs: ebPoRefs
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            notes: ebNotes.trim() || null,
          }),
        }
      );
      if (!res.ok) {
        showToast(t("batchSaveFailed"), "error");
        return;
      }
      showToast(t("batchSaved"), "success");
      setEditingBatch(null);
      await loadData();
    } finally {
      setSavingBatch(false);
    }
  };

  const openAdvanceBatch = (batch: EnrichedBatch) => {
    const effective = batch.stage === "in_transit" ? "china_warehouse" : batch.stage;
    const idx = PREORDER_STAGES.indexOf(effective);
    const next =
      idx >= 0 && idx < PREORDER_STAGES.length - 1
        ? PREORDER_STAGES[idx + 1]
        : "delivered";
    setAdvancingBatch(batch);
    setAdvBatchStage(next);
    setAdvBatchNoteTh("");
    setAdvBatchNoteEn("");
  };

  const handleAdvanceBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advancingBatch) return;
    setAdvBatchBusy(true);
    try {
      const res = await fetch("/api/admin/orders/advance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batch_id: advancingBatch.id,
          next_stage: advBatchStage,
          note_th: advBatchNoteTh.trim() || undefined,
          note_en: advBatchNoteEn.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d?.error || t("batchAdvanceFailed"), "error");
        return;
      }
      showToast(`${advancingBatch.batch_code} → ${advBatchStage}`, "success");
      setAdvancingBatch(null);
      await Promise.all([loadData(), onReloadAll()]);
    } finally {
      setAdvBatchBusy(false);
    }
  };

  if (loading && !summary && batches.length === 0) {
    return <div className="skeleton-shimmer h-[420px] rounded-2xl" />;
  }

  return (
    <div className="space-y-6">
      {/* 4-Card Zero-Miss SLA & Alert Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="surface-card rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>{t("slaUnpurchased")}</span>
            <ShoppingCart className="h-3.5 w-3.5 text-[var(--accent-amber-text)]" />
          </div>
          <div className="mono-num mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-[var(--accent-amber-text)]">
              {summary?.unpurchased_items ?? 0}
            </span>
            {(summary?.overdue_48h_orders ?? 0) > 0 ? (
              <span className="badge-danger text-[10px]">
                {t("slaOver48h", { count: summary!.overdue_48h_orders })}
              </span>
            ) : (summary?.overdue_24h_orders ?? 0) > 0 ? (
              <span className="badge-preorder text-[10px]">
                {t("slaOver24h", { count: summary!.overdue_24h_orders })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="surface-card rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>{t("slaBoughtOrIssues")}</span>
            <AlertTriangle
              className={`h-3.5 w-3.5 ${
                (summary?.issue_items ?? 0) > 0
                  ? "text-[var(--accent-rose-text)]"
                  : "text-[var(--ink-subtle)]"
              }`}
            />
          </div>
          <div className="mono-num mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-[var(--ink-primary)]">
              {summary?.bought_unbatched_items ?? 0}
            </span>
            {(summary?.issue_items ?? 0) > 0 ? (
              <span className="badge-danger text-[10px]">
                {t("slaIssuesCount", { count: summary!.issue_items })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="surface-card rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>{t("slaActiveBatches")}</span>
            <Boxes className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
          </div>
          <div className="mono-num mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-[var(--accent-cyan-text)]">
              {summary?.active_batches ?? batches.filter((b) => b.stage !== "shipped").length}
            </span>
            {(summary?.overdue_eta_batches ?? 0) > 0 ? (
              <span className="badge-danger text-[10px]">
                {t("slaOverdueEta", { count: summary!.overdue_eta_batches })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="surface-card rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>{t("slaArrivedTh")}</span>
            <Truck className="h-3.5 w-3.5 text-[var(--accent-emerald-text)]" />
          </div>
          <div className="mono-num mt-1 text-2xl font-bold text-[var(--accent-emerald-text)]">
            {summary?.arrived_th_orders ?? arrivedTh.length}
          </div>
        </div>
      </div>

      {/* Step 1 & Step 2: Buying Queue + Create Batch */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Step 1: FIFO Buying Queue */}
        <section className="surface-card rounded-2xl p-5 sm:p-6 lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                {t("step1Title")}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                {t("step1Desc")}
              </p>
            </div>
            {allPendingItemIds.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const text = groups
                      .map(
                        (g, idx) =>
                          `${idx + 1}. ${g.title_snapshot || g.sku} ×${g.qty_needed}\n   Variant: ${g.source_variant_name || "-"}\n   SKU: ${g.supplier_sku_id || g.sku || "-"}\n   Link: ${g.source_url || "-"}`
                      )
                      .join("\n\n");
                    void handleCopy(text, "all-buy-links");
                  }}
                  className="btn-secondary btn-sm"
                >
                  {copiedKey === "all-buy-links" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--accent-emerald-text)]" />
                      <span>{tCommon("copied")}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>ก๊อปลิงก์สั่งซื้อทั้งหมด</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="btn-secondary btn-sm"
                >
                  {allPendingItemIds.every((id) => selectedItemIds.includes(id))
                    ? t("deselectAll")
                    : t("selectAll")}
                </button>
              </div>
            ) : null}
          </div>

          {groups.length === 0 ? (
            <div className="surface-elevated flex flex-col items-center justify-center rounded-xl py-10 text-center">
              <CheckCircle2 className="mb-2 h-6 w-6 text-[var(--accent-emerald-text)]" />
              <p className="text-sm font-medium text-[var(--ink-primary)]">
                {t("procEmpty")}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                {t("procEmptyHint")}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {groups.map((grp, i) => {
                const gKey = grp.key ?? `${grp.supplier_sku_id ?? i}`;
                const allSelected =
                  grp.order_item_ids.length > 0 &&
                  grp.order_item_ids.every((id) => selectedItemIds.includes(id));
                const isExpanded = expandedGroups[gKey] ?? true;

                return (
                  <li
                    key={gKey}
                    className={`surface-elevated overflow-hidden rounded-xl border ${
                      grp.sla_level === "urgent_48h"
                        ? "border-[var(--accent-rose-border)]"
                        : grp.sla_level === "warn_24h"
                          ? "border-[var(--accent-amber-border)]"
                          : "border-[var(--border-hairline)]"
                    }`}
                  >
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={() =>
                            toggleGroupSelection(grp.order_item_ids)
                          }
                          className="mt-1 h-4 w-4 accent-[var(--accent-amber)]"
                          aria-label={grp.title_snapshot ?? gKey}
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[var(--ink-primary)]">
                              {grp.title_snapshot || grp.supplier_sku_id || "SKU"}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {grp.sla_level === "urgent_48h" ? (
                                <span className="badge-danger mono-num text-[10px]">
                                  <Clock className="h-3 w-3" />
                                  {grp.hours_waiting}h
                                </span>
                              ) : grp.sla_level === "warn_24h" ? (
                                <span className="badge-preorder mono-num text-[10px]">
                                  <Clock className="h-3 w-3" />
                                  {grp.hours_waiting}h
                                </span>
                              ) : null}
                              <span className="badge-preorder mono-num">
                                ×{grp.qty_needed}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                            {grp.supplier_sku_id ? (
                              <span className="badge-spec mono-num">
                                {grp.supplier_sku_id}
                              </span>
                            ) : null}
                            {grp.est_source_total != null ? (
                              <span className="mono-num font-semibold text-[var(--accent-cyan-text)]">
                                {t("estCost")}: {grp.source_currency ?? "CNY"}{" "}
                                {grp.est_source_total.toLocaleString()}
                              </span>
                            ) : null}
                          </div>

                          {grp.source_variant_name ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-xs text-[var(--ink-primary)] border border-[var(--border-hairline)]">
                                {grp.source_variant_name}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(
                                    grp.source_variant_name!,
                                    `var-${gKey}`
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-cyan-text)] hover:underline"
                              >
                                {copiedKey === `var-${gKey}` ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    {tCommon("copied")}
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    {t("copyVariant")}
                                  </>
                                )}
                              </button>
                            </div>
                          ) : null}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            {grp.source_url ? (
                              <a
                                href={grp.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-cyan-text)] hover:underline"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>{t("openSupplier")}</span>
                              </a>
                            ) : (
                              <span />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedGroups((prev) => ({
                                  ...prev,
                                  [gKey]: !isExpanded,
                                }))
                              }
                              className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                            >
                              <span>
                                {t("ordersCount", {
                                  count: grp.items?.length ?? grp.order_item_ids.length,
                                })}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Nested per-customer order items */}
                      {isExpanded && grp.items && grp.items.length > 0 ? (
                        <div className="mt-2 space-y-2 border-t border-[var(--border-hairline)] pt-2.5 pl-7">
                          {grp.items.map((it) => (
                            <div
                              key={it.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  aria-label={`${it.order_number} ${it.sku}`}
                                  checked={selectedItemIds.includes(it.id)}
                                  onChange={() => toggleItemSelection(it.id)}
                                  className="h-3.5 w-3.5 accent-[var(--accent-amber)]"
                                />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="mono-num font-semibold text-[var(--ink-primary)]">
                                      {it.order_number}
                                    </span>
                                    <span className="text-[var(--ink-muted)]">
                                      ×{it.qty}
                                    </span>
                                    <span className={statusBadgeClass(it.procurement_status)}>
                                      {statusLabel(it.procurement_status)}
                                    </span>
                                  </div>
                                  <div className="mono-num mt-0.5 flex flex-wrap gap-2 text-[11px] text-[var(--ink-subtle)]">
                                    <span>{it.customer_name}</span>
                                    {it.supplier_po_ref ? (
                                      <span className="text-[var(--accent-amber-text)]">
                                        PO: {it.supplier_po_ref}
                                      </span>
                                    ) : null}
                                    {it.cn_tracking_number ? (
                                      <span className="text-[var(--accent-cyan-text)]">
                                        CN: {it.cn_tracking_number}
                                      </span>
                                    ) : null}
                                    {it.procurement_note ? (
                                      <span className="text-[var(--ink-muted)]">
                                        • {it.procurement_note}
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => openEditItem(it)}
                                className="btn-secondary btn-sm min-h-[32px] px-2.5 text-[11px]"
                              >
                                <Edit3 className="h-3 w-3" />
                                <span>{t("updateProcurementBtn")}</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Step 2: Create China Batch */}
        <form
          onSubmit={handleCreateBatch}
          className="surface-card rounded-2xl p-5 sm:p-6 lg:col-span-5 space-y-4 h-fit"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
              {t("batchCreateTitle")}
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {t("step2Desc")}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="batch-code" className="field-label">
                {t("batchCodeLabel")}
              </label>
              <input
                id="batch-code"
                value={batchCode}
                onChange={(e) => setBatchCode(e.target.value)}
                className="field-input mono-num"
                required
              />
            </div>
            <div>
              <label htmlFor="batch-wh" className="field-label">
                {t("batchWarehouseLabel")}
              </label>
              <input
                id="batch-wh"
                value={warehouseCode}
                onChange={(e) => setWarehouseCode(e.target.value)}
                className="field-input mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="batch-agent" className="field-label">
                {t("batchAgentLabel")}
              </label>
              <input
                id="batch-agent"
                value={shippingAgent}
                onChange={(e) => setShippingAgent(e.target.value)}
                placeholder="J&T Cargo / Flash / Kerry"
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="batch-eta" className="field-label">
                {t("batchEtaLabel")}
              </label>
              <input
                id="batch-eta"
                type="date"
                value={etaArrival}
                onChange={(e) => setEtaArrival(e.target.value)}
                className="field-input mono-num"
              />
            </div>
          </div>

          <div>
            <label htmlFor="batch-po" className="field-label">
              {t("batchPoLabel")}
            </label>
            <input
              id="batch-po"
              value={poRefs}
              onChange={(e) => setPoRefs(e.target.value)}
              placeholder="TB-PO-12345, ALI-PO-9988"
              className="field-input mono-num"
            />
            {selectedStats.poRefs.length > 0 ? (
              <p className="field-hint mono-num">
                {t("autoMergedPo")}: {selectedStats.poRefs.join(", ")}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="batch-master-track" className="field-label">
              {t("batchMasterTrackingLabel")}
            </label>
            <input
              id="batch-master-track"
              value={masterTracking}
              onChange={(e) => setMasterTracking(e.target.value)}
              placeholder="CNTH-202701-001"
              className="field-input mono-num"
            />
          </div>

          <div className="rounded-xl border border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-rose-text)]">
              <Lock className="h-3.5 w-3.5" />
              <span>{t("internalOnlyHeading")}</span>
            </div>
            <div>
              <label htmlFor="batch-transport-mode" className="field-label">
                {t("transportModeLabel")}
              </label>
              <select
                id="batch-transport-mode"
                value={transportMode}
                onChange={(e) => setTransportMode(e.target.value as TransportMode)}
                className="field-input"
              >
                <option value="hand_carry_air">{t("transportHandCarry")}</option>
                <option value="air_cargo">{t("transportAirCargo")}</option>
                <option value="sea_freight">{t("transportSea")}</option>
                <option value="land_freight">{t("transportLand")}</option>
                <option value="other">{t("transportOther")}</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="batch-carrier-person" className="field-label">
                  {t("carrierPersonLabel")}
                </label>
                <input
                  id="batch-carrier-person"
                  value={carrierPerson}
                  onChange={(e) => setCarrierPerson(e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="batch-flight" className="field-label">
                  {t("flightRoundLabel")}
                </label>
                <input
                  id="batch-flight"
                  value={flightOrRound}
                  onChange={(e) => setFlightOrRound(e.target.value)}
                  placeholder="TG669 / Round 01"
                  className="field-input mono-num"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="batch-notes" className="field-label">
              {t("batchNotesLabel")}
            </label>
            <input
              id="batch-notes"
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              className="field-input"
            />
          </div>

          <div className="surface-elevated rounded-xl p-3 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[var(--ink-muted)]">
                {t("selectedItemsLabel")}
              </span>
              <span className="mono-num font-bold text-[var(--ink-primary)]">
                {selectedItemIds.length}
              </span>
            </div>
            {Object.entries(selectedStats.totalsByCurrency).map(([cur, amt]) => (
              <div key={cur} className="flex items-center justify-between">
                <span className="text-[var(--ink-muted)]">
                  {t("estCost")} ({cur})
                </span>
                <span className="mono-num font-semibold text-[var(--accent-cyan-text)]">
                  {amt.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </span>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={creatingBatch || selectedItemIds.length === 0}
            className="btn-primary w-full"
          >
            {creatingBatch ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : null}
            <span>{t("batchCreateBtn")}</span>
          </button>
        </form>
      </div>

      {/* Step 3: Active & Completed China Batches Board */}
      <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
              {t("step3Title")}
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {t("step3Desc")}
            </p>
          </div>
          <div className="flex gap-1.5">
            {(["active", "shipped", "all"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBatchFilter(mode)}
                className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  batchFilter === mode
                    ? "border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {mode === "active"
                  ? t("batchFilterActive")
                  : mode === "shipped"
                    ? t("batchFilterShipped")
                    : t("batchFilterAll")}
              </button>
            ))}
          </div>
        </div>

        {filteredBatches.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--ink-muted)]">
            {t("batchesEmpty")}
          </p>
        ) : (
          <div className="space-y-4">
            {filteredBatches.map((batch) => {
              const stageIdx = PREORDER_STAGES.indexOf(batch.stage);
              const isExpanded = expandedBatches[batch.id] ?? false;

              return (
                <div
                  key={batch.id}
                  className={`surface-elevated overflow-hidden rounded-xl border ${
                    batch.is_eta_overdue || batch.issue_count > 0
                      ? "border-[var(--accent-rose-border)]"
                      : "border-[var(--border-strong)]"
                  }`}
                >
                  <div className="p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="mono-num text-base font-bold text-[var(--ink-primary)]">
                            {batch.batch_code}
                          </span>
                          <span className="badge-mcp">
                            {tStages(`${batch.stage}.label`)}
                          </span>
                          {batch.is_eta_overdue ? (
                            <span className="badge-danger text-[10px]">
                              {t("batchEtaOverdue")}
                            </span>
                          ) : null}
                          {batch.issue_count > 0 ? (
                            <span className="badge-danger text-[10px]">
                              {t("slaIssuesCount", { count: batch.issue_count })}
                            </span>
                          ) : null}
                        </div>
                        <div className="mono-num flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]">
                          {batch.warehouse_code ? (
                            <span>WH: {batch.warehouse_code}</span>
                          ) : null}
                          {batch.shipping_agent ? (
                            <span>{batch.shipping_agent}</span>
                          ) : null}
                          {batch.cn_master_tracking ? (
                            <span className="text-[var(--accent-cyan-text)]">
                              Master: {batch.cn_master_tracking}
                            </span>
                          ) : null}
                          {batch.eta_arrival_th ? (
                            <span>ETA TH: {batch.eta_arrival_th}</span>
                          ) : null}
                        </div>
                        {batch.supplier_po_refs.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {batch.supplier_po_refs.map((po) => (
                              <span key={po} className="badge-spec mono-num text-[11px]">
                                PO: {po}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {batch.notes ? (
                          <p className="text-xs text-[var(--ink-muted)] pt-0.5">
                            {batch.notes}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="badge-danger text-[10px]">
                            <Lock className="h-3 w-3" />
                            <span>
                              {batch.transport_mode === "hand_carry_air"
                                ? t("transportHandCarry")
                                : batch.transport_mode === "air_cargo"
                                  ? t("transportAirCargo")
                                  : batch.transport_mode === "sea_freight"
                                    ? t("transportSea")
                                    : batch.transport_mode === "land_freight"
                                      ? t("transportLand")
                                      : t("transportOther")}
                            </span>
                          </span>
                          {batch.carrier_person ? (
                            <span className="badge-spec text-[11px]">
                              {batch.carrier_person}
                            </span>
                          ) : null}
                          {batch.flight_or_round ? (
                            <span className="badge-spec mono-num text-[11px]">
                              {batch.flight_or_round}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openEditBatch(batch)}
                          className="btn-secondary btn-sm"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>{t("editBatchBtn")}</span>
                        </button>
                        {batch.stage !== "delivered" ? (
                          <button
                            type="button"
                            onClick={() => openAdvanceBatch(batch)}
                            className="btn-primary btn-sm"
                          >
                            <Truck className="h-3.5 w-3.5" />
                            <span>{t("advanceBatchBtn")}</span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* 5-Stage Mini Progress Bar */}
                    <div className="grid grid-cols-5 gap-1.5">
                      {PREORDER_STAGES.map((st, idx) => (
                        <div key={st} className="space-y-1">
                          <div
                            className={`h-1.5 rounded-full ${
                              idx < stageIdx
                                ? "bg-[var(--accent-emerald)]"
                                : idx === stageIdx
                                  ? "bg-[var(--accent-amber)]"
                                  : "bg-[var(--border-hairline)]"
                            }`}
                          />
                          <div className="truncate text-[10px] font-medium text-[var(--ink-subtle)]">
                            {tStages(`${st}.short`)}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Readiness Checklist Meter */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3 text-xs">
                      <div className="flex flex-wrap gap-2 mono-num">
                        <span className="badge-spec">
                          {t("readinessOrders")}: {batch.order_count}
                        </span>
                        <span
                          className={
                            batch.bought_count === batch.item_count &&
                            batch.item_count > 0
                              ? "badge-verified"
                              : "badge-preorder"
                          }
                        >
                          {t("readinessBought")}: {batch.bought_count}/{batch.item_count}
                        </span>
                        <span
                          className={
                            batch.missing_po_count === 0
                              ? "badge-verified"
                              : "badge-danger"
                          }
                        >
                          {t("readinessPo")}: {batch.item_count - batch.missing_po_count}/{batch.item_count}
                        </span>
                        <span
                          className={
                            batch.qc_passed_count === batch.item_count &&
                            batch.item_count > 0
                              ? "badge-verified"
                              : "badge-spec"
                          }
                        >
                          {t("readinessQc")}: {batch.qc_passed_count}/{batch.item_count}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBatches((prev) => ({
                            ...prev,
                            [batch.id]: !isExpanded,
                          }))
                        }
                        className="inline-flex items-center gap-1 font-semibold text-[var(--accent-cyan-text)] hover:underline"
                      >
                        <span>
                          {isExpanded ? t("hideManifest") : t("showManifest")}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expandable Batch Manifest */}
                  {isExpanded ? (
                    <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4">
                      {batch.orders.length === 0 ? (
                        <p className="text-xs text-[var(--ink-muted)]">
                          {t("manifestEmpty")}
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[var(--border-hairline)] uppercase text-[var(--ink-subtle)]">
                              <tr>
                                <th className="py-2 pr-3">Order</th>
                                <th className="py-2 pr-3">SKU / Variant</th>
                                <th className="py-2 pr-3">Qty</th>
                                <th className="py-2 pr-3">Status</th>
                                <th className="py-2 pr-3">PO / CN Tracking</th>
                                <th className="py-2 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border-hairline)]">
                              {batch.orders.flatMap((ord) =>
                                ord.items.map((it) => (
                                  <tr key={it.id}>
                                    <td className="py-2.5 pr-3 mono-num font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                                      <div>{ord.order_number}</div>
                                      <div className="font-sans text-[11px] font-normal text-[var(--ink-subtle)]">
                                        {ord.customer_name}
                                      </div>
                                    </td>
                                    <td className="py-2.5 pr-3">
                                      <div className="mono-num text-[var(--ink-primary)]">
                                        {it.sku}
                                      </div>
                                      {it.source_variant_name ? (
                                        <div className="text-[11px] text-[var(--ink-muted)]">
                                          {it.source_variant_name}
                                        </div>
                                      ) : null}
                                    </td>
                                    <td className="py-2.5 pr-3 mono-num text-[var(--ink-primary)]">
                                      {it.qty}
                                    </td>
                                    <td className="py-2.5 pr-3">
                                      <span className={statusBadgeClass(it.procurement_status)}>
                                        {statusLabel(it.procurement_status)}
                                      </span>
                                    </td>
                                    <td className="py-2.5 pr-3 mono-num text-[11px] text-[var(--ink-muted)]">
                                      <div>PO: {it.supplier_po_ref || "—"}</div>
                                      <div>CN: {it.cn_tracking_number || "—"}</div>
                                    </td>
                                    <td className="py-2.5 text-right">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openEditItem({
                                            ...it,
                                            order_id: ord.id,
                                            order_number: ord.order_number,
                                            customer_name: ord.customer_name,
                                          })
                                        }
                                        className="btn-secondary btn-sm min-h-[32px] px-2.5 text-[11px]"
                                      >
                                        <Edit3 className="h-3 w-3" />
                                        <span>{t("updateProcurementBtn")}</span>
                                      </button>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Step 4: Arrived in Thailand — Ready to Dispatch */}
      {arrivedTh.length > 0 ? (
        <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-3 border-[var(--accent-emerald-border)]">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-5 w-5 text-[var(--accent-emerald-text)]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                {t("step4Title")}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                {t("step4Desc")}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {arrivedTh.map((ord) => {
              const addr = ord.shipping_address;
              const formattedAddr = addr
                ? [
                    addr.line1,
                    addr.line2,
                    addr.district,
                    `${addr.province} ${addr.postal_code}`.trim(),
                    addr.country_code,
                  ]
                    .filter(Boolean)
                    .join(", ")
                : "";
              const labelText = [
                ord.customer_name || "",
                ord.customer_phone ? `โทร: ${ord.customer_phone}` : "",
                formattedAddr,
                `Order: ${ord.order_number}`,
              ]
                .filter(Boolean)
                .join("\n");

              return (
                <div
                  key={ord.id}
                  className="surface-elevated flex flex-col justify-between gap-3 rounded-xl p-3.5"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="mono-num text-sm font-semibold text-[var(--ink-primary)]">
                        {ord.order_number}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(labelText);
                          showToast("คัดลอกที่อยู่จัดส่งแล้ว", "success");
                        }}
                        className="btn-ghost btn-sm px-2 py-1 text-[11px]"
                        title="Copy shipping address"
                      >
                        <Copy className="h-3 w-3" />
                        <span>Copy</span>
                      </button>
                    </div>
                    <div className="text-xs font-medium text-[var(--ink-primary)]">
                      {ord.customer_name}
                      {ord.customer_phone ? ` • ${ord.customer_phone}` : ""}
                    </div>
                    {formattedAddr ? (
                      <div className="text-[11px] leading-relaxed text-[var(--ink-muted)] break-words">
                        {formattedAddr}
                      </div>
                    ) : null}
                    {ord.items && ord.items.length > 0 ? (
                      <div className="pt-1 text-[11px] text-[var(--ink-subtle)] space-y-0.5">
                        {ord.items.map((it) => (
                          <div key={it.id} className="truncate">
                            ×{it.qty} {it.sku}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenAdvanceOrder(ord)}
                    className="btn-primary btn-sm w-full justify-center"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    <span>{t("dispatchBtn")}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Modal: Update Per-Item Procurement / PO / CN Tracking / QC */}
      {editingItem ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("procModalTitle")}
        >
          <div
            className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setEditingItem(null)}
          />
          <form
            onSubmit={handleSaveItem}
            className="surface-card relative z-10 w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  {t("procModalTitle")}
                </h2>
                <p className="mono-num text-xs text-[var(--ink-muted)]">
                  {editingItem.order_number} • ×{editingItem.qty}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="btn-ghost min-h-[36px] min-w-[36px] px-1"
                aria-label={tCommon("close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label htmlFor="pi-status" className="field-label">
                {t("procStatusLabel")}
              </label>
              <select
                id="pi-status"
                value={itemStatus}
                onChange={(e) => setItemStatus(e.target.value as ProcurementStatus)}
                className="field-input"
              >
                <option value="pending">{t("procStatusPending")}</option>
                <option value="bought">{t("procStatusBought")}</option>
                <option value="cn_shipped">{t("procStatusCnShipped")}</option>
                <option value="qc_passed">{t("procStatusQcPassed")}</option>
                <option value="issue">{t("procStatusIssue")}</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pi-po" className="field-label">
                  {t("procPoLabel")}
                </label>
                <input
                  id="pi-po"
                  value={itemPo}
                  onChange={(e) => setItemPo(e.target.value)}
                  placeholder="TB-PO-..."
                  className="field-input mono-num"
                />
              </div>
              <div>
                <label htmlFor="pi-cn-track" className="field-label">
                  {t("procCnTrackLabel")}
                </label>
                <input
                  id="pi-cn-track"
                  value={itemCnTrack}
                  onChange={(e) => setItemCnTrack(e.target.value)}
                  placeholder="SF1450..."
                  className="field-input mono-num"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pi-cost" className="field-label">
                {t("procActualCostLabel")}
              </label>
              <input
                id="pi-cost"
                type="number"
                step="0.01"
                value={itemActualCost}
                onChange={(e) => setItemActualCost(e.target.value)}
                className="field-input mono-num"
              />
            </div>

            <div>
              <label htmlFor="pi-note" className="field-label">
                {t("procNoteLabel")}
              </label>
              <input
                id="pi-note"
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
                placeholder="เช่น สั่งสีดำเรียบร้อย / รอร้านตอบกลับ"
                className="field-input"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="btn-secondary"
              >
                {tCommon("cancel")}
              </button>
              <button
                type="submit"
                disabled={savingItem}
                className="btn-primary"
              >
                {savingItem ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                <span>{tCommon("save")}</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Modal: Edit Batch Metadata */}
      {editingBatch ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("editBatchTitle")}
        >
          <div
            className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setEditingBatch(null)}
          />
          <form
            onSubmit={handleSaveBatch}
            className="surface-card relative z-10 w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  {t("editBatchTitle")}
                </h2>
                <p className="mono-num text-xs text-[var(--accent-cyan-text)]">
                  {editingBatch.batch_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBatch(null)}
                className="btn-ghost min-h-[36px] min-w-[36px] px-1"
                aria-label={tCommon("close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="eb-wh" className="field-label">
                  {t("batchWarehouseLabel")}
                </label>
                <input
                  id="eb-wh"
                  value={ebWarehouse}
                  onChange={(e) => setEbWarehouse(e.target.value)}
                  className="field-input mono-num"
                />
              </div>
              <div>
                <label htmlFor="eb-eta" className="field-label">
                  {t("batchEtaLabel")}
                </label>
                <input
                  id="eb-eta"
                  type="date"
                  value={ebEta}
                  onChange={(e) => setEbEta(e.target.value)}
                  className="field-input mono-num"
                />
              </div>
            </div>

            <div>
              <label htmlFor="eb-agent" className="field-label">
                {t("batchAgentLabel")}
              </label>
              <input
                id="eb-agent"
                value={ebAgent}
                onChange={(e) => setEbAgent(e.target.value)}
                className="field-input"
              />
            </div>

            <div>
              <label htmlFor="eb-track" className="field-label">
                {t("batchMasterTrackingLabel")}
              </label>
              <input
                id="eb-track"
                value={ebTracking}
                onChange={(e) => setEbTracking(e.target.value)}
                className="field-input mono-num"
              />
            </div>

            <div className="rounded-xl border border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-rose-text)]">
                <Lock className="h-3.5 w-3.5" />
                <span>{t("internalOnlyHeading")}</span>
              </div>
              <select
                value={ebTransportMode}
                onChange={(e) => setEbTransportMode(e.target.value as TransportMode)}
                className="field-input"
              >
                <option value="hand_carry_air">{t("transportHandCarry")}</option>
                <option value="air_cargo">{t("transportAirCargo")}</option>
                <option value="sea_freight">{t("transportSea")}</option>
                <option value="land_freight">{t("transportLand")}</option>
                <option value="other">{t("transportOther")}</option>
              </select>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  value={ebCarrierPerson}
                  onChange={(e) => setEbCarrierPerson(e.target.value)}
                  placeholder={t("carrierPersonLabel")}
                  className="field-input"
                />
                <input
                  value={ebFlightOrRound}
                  onChange={(e) => setEbFlightOrRound(e.target.value)}
                  placeholder={t("flightRoundLabel")}
                  className="field-input mono-num"
                />
              </div>
            </div>

            <div>
              <label htmlFor="eb-po" className="field-label">
                {t("batchPoLabel")}
              </label>
              <input
                id="eb-po"
                value={ebPoRefs}
                onChange={(e) => setEbPoRefs(e.target.value)}
                className="field-input mono-num"
              />
            </div>

            <div>
              <label htmlFor="eb-notes" className="field-label">
                {t("batchNotesLabel")}
              </label>
              <input
                id="eb-notes"
                value={ebNotes}
                onChange={(e) => setEbNotes(e.target.value)}
                className="field-input"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingBatch(null)}
                className="btn-secondary"
              >
                {tCommon("cancel")}
              </button>
              <button
                type="submit"
                disabled={savingBatch}
                className="btn-primary"
              >
                {savingBatch ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                <span>{tCommon("save")}</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Modal: Advance Whole Batch Stage */}
      {advancingBatch ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("advanceBatchTitle")}
        >
          <div
            className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setAdvancingBatch(null)}
          />
          <form
            onSubmit={handleAdvanceBatch}
            className="surface-card relative z-10 w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  {t("advanceBatchTitle")}
                </h2>
                <p className="mono-num text-xs text-[var(--accent-cyan-text)]">
                  {advancingBatch.batch_code} ({advancingBatch.order_count} orders)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdvancingBatch(null)}
                className="btn-ghost min-h-[36px] min-w-[36px] px-1"
                aria-label={tCommon("close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {advancingBatch.issue_count > 0 ||
            advancingBatch.qc_passed_count < advancingBatch.item_count ? (
              <div className="callout-amber flex items-start gap-2 text-xs">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-amber-text)]" />
                <span>
                  {t("advanceBatchWarning", {
                    qcDone: advancingBatch.qc_passed_count,
                    total: advancingBatch.item_count,
                    issues: advancingBatch.issue_count,
                  })}
                </span>
              </div>
            ) : null}

            <div>
              <label htmlFor="adv-batch-stage" className="field-label">
                {t("advanceNextStage")}
              </label>
              <select
                id="adv-batch-stage"
                value={advBatchStage}
                onChange={(e) => setAdvBatchStage(e.target.value as PreorderStage)}
                className="field-input"
              >
                {PREORDER_STAGES.filter(
                  (st) =>
                    PREORDER_STAGES.indexOf(st) >
                    PREORDER_STAGES.indexOf(advancingBatch.stage)
                ).map((st) => (
                  <option key={st} value={st}>
                    {tStages(`${st}.label`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="adv-b-note-th" className="field-label">
                {t("advanceNoteTh")}
              </label>
              <input
                id="adv-b-note-th"
                value={advBatchNoteTh}
                onChange={(e) => setAdvBatchNoteTh(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="adv-b-note-en" className="field-label">
                {t("advanceNoteEn")}
              </label>
              <input
                id="adv-b-note-en"
                value={advBatchNoteEn}
                onChange={(e) => setAdvBatchNoteEn(e.target.value)}
                className="field-input"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdvancingBatch(null)}
                className="btn-secondary"
              >
                {tCommon("cancel")}
              </button>
              <button
                type="submit"
                disabled={advBatchBusy}
                className="btn-primary"
              >
                {advBatchBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                <span>{t("advanceSubmit")}</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
