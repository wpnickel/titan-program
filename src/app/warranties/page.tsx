import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Pill, ui } from "@/components/ui";
import { requireWarrantyAccess } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { WarrantyRow, type WarrantyItem } from "./warranty-row";

export const instant = false;

const monthTitle = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

type MonthRow = { month_start: string; total: number; approved: number };

export default async function WarrantiesPage({ searchParams }: { searchParams: Promise<{ month?: string; show?: string }> }) {
  const profile = await requireWarrantyAccess();
  const { month: monthParam, show } = await searchParams;
  const supabase = await createClient();

  const { data: monthData } = await supabase.rpc("warranty_months");
  const months = ((monthData ?? []) as MonthRow[]).sort((a, b) => b.month_start.localeCompare(a.month_start));
  // Open on the oldest month that still has warranties waiting, otherwise the newest.
  const month = months.find((m) => m.month_start === monthParam)
    ?? [...months].reverse().find((m) => m.approved < m.total) ?? months[0];

  const { data: listData } = month ? await supabase.rpc("warranty_list", { p_month: month.month_start }) : { data: [] };
  const all = (listData ?? []) as WarrantyItem[];
  const filter = show === "waiting" || show === "approved" ? show : "all";
  const items = all.filter((w) => (filter === "waiting" ? !w.approved_at : filter === "approved" ? Boolean(w.approved_at) : true));

  const byDealership = new Map<string, Map<string, WarrantyItem[]>>();
  for (const w of items) {
    const reps = byDealership.get(w.dealership) ?? new Map<string, WarrantyItem[]>();
    reps.set(w.rep_name, [...(reps.get(w.rep_name) ?? []), w]);
    byDealership.set(w.dealership, reps);
  }
  const waiting = month ? month.total - month.approved : 0;
  const href = (m: string, s: string) => `/warranties?month=${m}${s === "all" ? "" : `&show=${s}`}`;

  return (
    <AppShell profile={profile}>
      <main className="mx-auto flex max-w-[1100px] flex-col gap-6 px-4 py-8 sm:px-8">
        <div>
          <h1 className="text-[28px] font-extrabold">Warranties</h1>
          <p className="mt-1 text-[15px] text-[#5B5F66]">Warranties sold each month, shown once the month&apos;s audit is finalized. Approve each one after your own review.</p>
        </div>

        {months.length === 0 ? (
          <section className={`${ui.card} p-8 text-center text-[15px] text-[#5B5F66]`}>
            Nothing to review yet. A month appears here after its audit is finalized.
          </section>
        ) : (
          <>
            <nav aria-label="Month" className="flex flex-wrap gap-2">
              {months.map((m) => {
                const on = m.month_start === month?.month_start;
                const done = m.approved === m.total;
                return (
                  <Link key={m.month_start} href={href(m.month_start, "all")} aria-current={on ? "page" : undefined}
                    className={`rounded-full px-4 py-2 text-sm font-bold ${on ? "bg-[#111214] text-white" : "border border-[#CFD1D6] text-[#3A3D42] hover:border-[#111214]"}`}>
                    {monthTitle(m.month_start)} <span className={on ? "text-white/70" : done ? "text-[#1F7A3D]" : "text-[#C8173F]"}>· {m.approved}/{m.total}</span>
                  </Link>
                );
              })}
            </nav>

            {month && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-extrabold">{monthTitle(month.month_start)}</h2>
                  {waiting === 0 ? <Pill tone="green">All approved</Pill> : <Pill tone="amber">{waiting} waiting</Pill>}
                </div>
                <div role="group" aria-label="Show" className="flex gap-1 rounded-xl bg-[#F0F0F2] p-1">
                  {([["all", "All"], ["waiting", "Not approved"], ["approved", "Approved"]] as const).map(([k, label]) => (
                    <Link key={k} href={href(month.month_start, k)} aria-current={filter === k ? "page" : undefined}
                      className={`rounded-[9px] px-3.5 py-1.5 text-sm font-semibold ${filter === k ? "bg-[#111214] text-white" : "text-[#3A3D42] hover:bg-white/70"}`}>{label}</Link>
                  ))}
                </div>
              </div>
            )}

            {byDealership.size === 0 ? (
              <section className={`${ui.card} p-8 text-center text-[15px] text-[#5B5F66]`}>No warranties in this view.</section>
            ) : (
              [...byDealership.entries()].map(([dealership, reps]) => (
                <section key={dealership} className={`${ui.card} flex flex-col gap-4 p-6`}>
                  <h3 className="text-lg font-extrabold">{dealership}</h3>
                  {[...reps.entries()].map(([rep, list]) => (
                    <div key={rep} className="flex flex-col gap-2.5">
                      <div className="text-[13px] font-extrabold tracking-[0.06em] text-[#5B5F66]">{rep.toUpperCase()}</div>
                      <ul className="flex flex-col gap-3">{list.map((w) => <WarrantyRow key={w.card_id} item={w} />)}</ul>
                    </div>
                  ))}
                </section>
              ))
            )}
          </>
        )}
      </main>
    </AppShell>
  );
}
