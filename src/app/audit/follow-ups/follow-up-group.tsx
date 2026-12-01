"use client";

import { useState } from "react";
import { ui } from "@/components/ui";

/** One dealership's email: an editable draft with the questions in it, ready to copy or open in the mail app. */
export function FollowUpEmail({ dealership, recipients, subject, draft }: {
  dealership: string; recipients: { name: string; email: string }[]; subject: string; draft: string;
}) {
  const [text, setText] = useState(draft);
  const [copied, setCopied] = useState(false);
  const to = recipients.map((r) => r.email).join(",");
  const mailto = `mailto:${encodeURIComponent(to).replace(/%2C/g, ",").replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the draft can still be selected by hand */ }
  }

  return (
    <div className="mt-4 rounded-[14px] bg-[#F7F7F8] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[13px] font-bold">Email to {dealership}</div>
        <div className="text-[13px] text-[#5B5F66]">
          {recipients.length > 0 ? <>To: {recipients.map((r) => `${r.name} <${r.email}>`).join(", ")}</> : "No dealership admin is set up for this dealership yet."}
        </div>
      </div>
      <div className="mt-1 text-[13px] text-[#5B5F66]">Subject: {subject}</div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(24, Math.max(8, text.split("\n").length + 1))}
        aria-label={`Email text for ${dealership}`}
        className="mt-2 w-full rounded-[10px] border border-[#CFD1D6] bg-white px-3 py-2.5 text-sm leading-relaxed text-[#111214] outline-none focus:border-[#C8173F] focus:ring-4 focus:ring-[#C8173F]/10" />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={ui.secondary}>{copied ? "Copied" : "Copy email text"}</button>
        <a href={mailto} className={`${ui.secondary} !text-[#111214]`}>Open in my email app</a>
      </div>
    </div>
  );
}
