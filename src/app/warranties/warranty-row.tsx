"use client";

import { useState, useTransition } from "react";
import { Pill, ui } from "@/components/ui";
import { reviewWarranty } from "./actions";

export type WarrantyItem = {
  card_id: string; dealership: string; rep_name: string; business_name: string; contract_number: string | null; sale_date: string;
  warranty_level: number; warranty_address: string; approved_at: string | null; approved_by_name: string | null; note: string | null;
};

const dollars = (n: number) => `$${(n / 1000).toLocaleString("en-US")}k`;
const shortDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: iso.length === 10 ? "UTC" : "America/New_York" });

/** One warranty: what it is, whether it is approved, and the buttons to approve or take the approval back. */
export function WarrantyRow({ item }: { item: WarrantyItem }) {
  const [note, setNote] = useState(item.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const approved = Boolean(item.approved_at);
  const changed = note.trim() !== (item.note ?? "").trim();

  function run(next: boolean) {
    setError(null);
    start(async () => {
      const r = await reviewWarranty(item.card_id, next, note);
      if (r.error) setError(r.error);
    });
  }

  return (
    <li className={`flex flex-col gap-3 rounded-[14px] border-2 p-4 ${approved ? "border-[#BFE3CB] bg-[#F6FBF8]" : "border-[#E6E7EA] bg-white"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[15px] font-extrabold">{item.business_name}</div>
          <div className="text-[13px] text-[#5B5F66]">
            {item.rep_name} · Sold {shortDate(item.sale_date)}{item.contract_number ? ` · Contract ${item.contract_number}` : ""}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone="dark">{dollars(item.warranty_level)} warranty</Pill>
          {approved ? <Pill tone="green">Approved</Pill> : <Pill tone="amber">Not Approved</Pill>}
        </div>
      </div>
      <div className="text-sm"><span className="font-semibold text-[#3A3D42]">Installed at: </span>{item.warranty_address}</div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1">
          <span className={ui.label}>Note (Optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Anything the council wants to record" className={ui.input} />
        </label>
        {approved ? (
          <button type="button" disabled={pending} onClick={() => run(false)} className={ui.secondary}>Remove Approval</button>
        ) : (
          <button type="button" disabled={pending} onClick={() => run(true)} className={ui.primary}>Approve</button>
        )}
        {changed && <button type="button" disabled={pending} onClick={() => run(approved)} className={ui.secondary}>Save Note</button>}
      </div>
      {approved && item.approved_by_name && <div className="text-xs text-[#5B5F66]">Approved by {item.approved_by_name} on {shortDate(item.approved_at!)}</div>}
      {error && <p role="alert" className="text-sm font-semibold text-[#C8173F]">{error}</p>}
    </li>
  );
}
