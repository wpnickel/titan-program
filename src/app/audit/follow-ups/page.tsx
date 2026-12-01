import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Pill, ui } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { REASONS, type QueueRow } from "../audit-types";
import { FollowUpEmail } from "./follow-up-group";

export const instant = false;

const monthTitle = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

type Admin = { email: string; first_name: string; last_name: string; dealerships: { name: string } | null };

export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const profile = await requireSuperAdmin();
  const { month: monthParam } = await searchParams;
  const supabase = await createClient();

  const { data: monthRows } = await supabase.rpc("audit_months");
  const months = ((monthRows ?? []) as { month_start: string; status: string; on_hold: number }[]).sort((a, b) => b.month_start.localeCompare(a.month_start));
  const month = months.find((m) => m.month_start === monthParam)
    ?? months.find((m) => m.status === "in_audit") ?? months.find((m) => m.on_hold > 0) ?? months[0];

  const { data: queueData } = month ? await supabase.rpc("audit_queue", { p_month: month.month_start }) : { data: [] };
  const queue = (queueData ?? []) as QueueRow[];
  const waiting = queue.filter((q) => q.audit_status === "on_hold");
  const toDo = queue.filter((q) => q.audit_status === "unreviewed").length;

  const { data: adminRows } = await supabase.from("profiles")
    .select("email, first_name, last_name, dealerships(name)")
    .in("preset", ["team_admin", "manager_owner"]).eq("active", true);
  const admins = (adminRows ?? []) as unknown as Admin[];

  // Dealership, then salesperson, then the cards, all in alphabetical order.
  const byDealership = new Map<string, Map<string, QueueRow[]>>();
  for (const q of waiting) {
    const reps = byDealership.get(q.dealership) ?? new Map<string, QueueRow[]>();
    reps.set(q.rep_name, [...(reps.get(q.rep_name) ?? []), q]);
    byDealership.set(q.dealership, reps);
  }
  const dealerships = [...byDealership.keys()].sort((a, b) => a.localeCompare(b));

  const title = month ? monthTitle(month.month_start) : "";

  return (
    <AppShell profile={profile}>
      <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href={month ? `/audit?month=${month.month_start}` : "/audit"} className="text-[13px] font-bold !text-[#C8173F] hover:underline">← Back to the audit</Link>
            <h1 className="mt-1 text-[26px] font-extrabold tracking-tight">Follow-ups{title ? ` · ${title}` : ""}</h1>
            <p className="text-sm text-[#5B5F66]">Cards that are still waiting on an answer, by dealership and salesperson, with your notes. Each dealership gets one email draft you can edit.</p>
          </div>
          <div role="group" aria-label="Month" className="flex flex-wrap gap-1 rounded-xl bg-[#F0F0F2] p-1">
            {months.filter((m) => m.on_hold > 0 || m.month_start === month?.month_start).slice(0, 6).map((m) => (
              <Link key={m.month_start} href={`/audit/follow-ups?month=${m.month_start}`}
                className={`flex h-9 items-center rounded-[9px] px-3.5 text-sm ${m.month_start === month?.month_start ? "bg-[#111214] font-bold !text-white" : "font-semibold !text-[#3A3D42] hover:bg-white/70"}`}>
                {new Date(`${m.month_start}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}
              </Link>
            ))}
          </div>
        </div>

        {toDo > 0 && (
          <p className="rounded-xl bg-[#FFF4DC] px-4 py-2.5 text-sm font-semibold text-[#7A4B00]">
            {toDo} {toDo === 1 ? "card is" : "cards are"} still to audit in {title}. This page lists only the cards you put on hold.
          </p>
        )}

        {waiting.length === 0 ? (
          <div className={`${ui.card} p-8 text-center text-[15px] text-[#5B5F66]`}>
            Nothing is waiting in {title || "this month"}. Cards you put on hold in the audit show up here with their notes.
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold">{waiting.length} {waiting.length === 1 ? "card" : "cards"} waiting across {dealerships.length} {dealerships.length === 1 ? "dealership" : "dealerships"}</p>
            {dealerships.map((d) => {
              const reps = byDealership.get(d)!;
              const repNames = [...reps.keys()].sort((a, b) => a.localeCompare(b));
              const recipients = admins.filter((a) => a.dealerships?.name === d).map((a) => ({ name: `${a.first_name} ${a.last_name}`, email: a.email }));
              const greeting = recipients.length > 0 ? `Hi ${recipients.map((r) => r.name.split(" ")[0]).join(" and ")},` : "Hi,";
              let n = 0;
              const sections = repNames.map((r) => `${r}\n` + reps.get(r)!.map((c) => `${++n}. ${c.business_name} (sold ${shortDate(c.sale_date)}): ${oneLine(c.notes ?? "") || "Can you confirm the details on this card?"}`).join("\n")).join("\n\n");
              const draft = `${greeting}\n\nWe are finishing the audit of ${title} tally cards and have ${n === 1 ? "a question" : "a few questions"} before we can approve ${n === 1 ? "this one" : "these"}:\n\n${sections}\n\nThank you!`;
              return (
                <section key={d} className={`${ui.card} p-5`} aria-label={d}>
                  <h2 className="text-lg font-extrabold">{d}</h2>
                  {repNames.map((r) => (
                    <div key={r} className="mt-3">
                      <h3 className="text-sm font-extrabold text-[#3A3D42]">{r}</h3>
                      <ul className="mt-1.5 divide-y divide-[#E6E7EA] rounded-xl border border-[#E6E7EA]">
                        {reps.get(r)!.map((c) => (
                          <li key={c.card_id} className="px-3.5 py-3">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <Link href={`/audit?month=${month!.month_start}&card=${c.card_id}`} className="text-[15px] font-bold !text-[#111214] hover:underline">{c.business_name}</Link>
                              <span className="text-[13px] text-[#5B5F66]">sold {shortDate(c.sale_date)}</span>
                              {c.reasons.map((t) => REASONS[t] && <Pill key={t} tone="amber">{REASONS[t].tag}</Pill>)}
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-[#3A3D42]">{c.notes?.trim() || <span className="text-[#8E929A]">No note yet</span>}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  <FollowUpEmail dealership={d} recipients={recipients} subject={`Titan Program: questions on ${title} tally cards`} draft={draft} />
                </section>
              );
            })}
          </>
        )}
      </main>
    </AppShell>
  );
}
