import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Pill, ui } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { YearSelect } from "./year-select";
import { TYPE_LABELS, money, needsUpload, type CustomerType } from "@/lib/cards";

export const instant = false;

/** Tags a card can be found by. Each one is a filter the database can apply, and several can be combined. */
const TAGS = [
  { key: "new_logo", label: "New Logo" },
  { key: "existing", label: "Existing" },
  { key: "residential", label: "Residential" },
  { key: "addendum", label: "Addendum" },
  { key: "late", label: "Late Entry" },
  { key: "under12", label: "Under 12 Months" },
  { key: "draft", label: "Draft" },
] as const;

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const monthName = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function CardsPage({ searchParams }: { searchParams: Promise<{ month?: string; year?: string; q?: string; page?: string; tag?: string | string[] }> }) {
  const profile = await requireUser();
  const { month: wanted, year: wantedYear, q: rawQ, page: rawPage, tag: rawTag } = await searchParams;
  const isAdmin = profile.preset === "super_admin";
  const supabase = await createClient();

  const [{ data: monthRows }, { data: reps }] = await Promise.all([
    supabase.from("months").select("month_start, status").order("month_start", { ascending: false }).limit(240),
    supabase.rpc("enterable_reps"),
  ]);
  const allMonths = monthRows ?? [];
  const yearOf = (iso: string) => Number(iso.slice(0, 4));
  const years = [...new Set(allMonths.map((m) => yearOf(m.month_start)))].sort((a, b) => b - a);
  // Everyone sees the current year. Only the super admin can pick another year. (If the current year has no months yet, the latest year is used.)
  const thisYear = Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }).slice(0, 4));
  const defaultYear = years.includes(thisYear) ? thisYear : years[0] ?? thisYear;
  const year = isAdmin && wantedYear && years.includes(Number(wantedYear)) ? Number(wantedYear) : defaultYear;
  const months = allMonths.filter((m) => yearOf(m.month_start) === year);
  // Only the super admin can look at the whole year at once (month=all).
  const fullYear = isAdmin && wanted === "all" && months.length > 0;
  const month = fullYear ? undefined : months.find((m) => m.month_start === wanted) ?? months[0];
  const q = (rawQ ?? "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  const tags = TAGS.filter((t) => (Array.isArray(rawTag) ? rawTag : rawTag ? [rawTag] : []).includes(t.key)).map((t) => t.key);
  const pageNo = Math.max(1, Math.floor(Number(rawPage)) || 1);
  const byMonth = new Map(months.map((m) => [Number(m.month_start.slice(5, 7)), m]));

  // Search works in every view: business name, contract number or salesperson.
  let searchOr: string | null = null;
  if (q) {
    const parts = q.split(/\s+/);
    const repFilter = parts.length >= 2
      ? `first_name.ilike.%${parts[0]}%,last_name.ilike.%${parts.slice(1).join(" ")}%`
      : `first_name.ilike.%${q}%,last_name.ilike.%${q}%`;
    const { data: matchReps } = await supabase.from("reps").select("id, first_name, last_name").or(
      parts.length >= 2 ? `and(${repFilter}),first_name.ilike.%${q}%,last_name.ilike.%${q}%` : repFilter).limit(200);
    const ids = (matchReps ?? []).map((r) => r.id);
    searchOr = `business_name.ilike.%${q}%,contract_number.ilike.%${q}%${ids.length ? `,rep_id.in.(${ids.join(",")})` : ""}`;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scoped = (query: any) => {
    let x = query.is("deleted_at", null);
    x = fullYear ? x.gte("entry_month", `${year}-01-01`).lte("entry_month", `${year}-12-31`) : x.eq("entry_month", month?.month_start ?? "1900-01-01");
    if (tags.includes("new_logo")) x = x.eq("customer_type", "new_logo");
    if (tags.includes("existing")) x = x.eq("customer_type", "existing");
    if (tags.includes("residential")) x = x.eq("customer_type", "residential");
    if (tags.includes("addendum")) x = x.eq("addendum", true);
    if (tags.includes("late")) x = x.eq("is_late_entry", true);
    if (tags.includes("under12")) x = x.lt("term_months", 12);
    if (tags.includes("draft")) x = x.eq("submitted", false);
    return searchOr ? x.or(searchOr) : x;
  };
  const PAGE_SIZE = 100;
  const { data: cards, count: totalCount } = months.length
    ? await scoped(supabase
        .from("tally_cards")
        .select("id, entry_month, business_name, sale_date, customer_type, addendum, points, is_new_logo, is_late_entry, submitted, tcv, term_months, tally_card_files(id), reps(first_name, last_name), dealerships(name)", { count: "exact" }))
        .order("sale_date", { ascending: false }).order("created_at", { ascending: false }).range((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE - 1)
    : { data: [], count: 0 };
  type CardRow = { id: string; entry_month: string; business_name: string; sale_date: string; customer_type: string; addendum: boolean; points: number; is_new_logo: boolean; is_late_entry: boolean; submitted: boolean; tcv: number; term_months: number; tally_card_files: { id: string }[]; reps: unknown; dealerships: unknown };
  const rows = (cards ?? []) as CardRow[];
  const total = totalCount ?? rows.length;
  // The summary tiles cover every matching card, not only this page.
  let totalPoints = 0, newLogos = 0;
  for (let from = 0; months.length && from < 10000; from += 1000) {
    const { data: chunk } = await scoped(supabase.from("tally_cards").select("points, is_new_logo")).order("id").range(from, from + 999);
    for (const c of (chunk ?? []) as { points: number; is_new_logo: boolean }[]) { totalPoints += c.points; if (c.is_new_logo) newLogos++; }
    if ((chunk ?? []).length < 1000) break;
  }
  const { data: similarIds } = rows.length
    ? await supabase.rpc("cards_with_similar_customer", { p_cards: rows.filter((r) => r.customer_type === "new_logo" && !r.addendum).map((r) => r.id) })
    : { data: [] };
  const similar = new Set((similarIds ?? []) as unknown as string[]);
  const dealerships = new Set(rows.map((r) => (r.dealerships as unknown as { name: string }).name));
  const canEnter = (reps ?? []).length > 0;
  /** A link to this list that keeps the search words. */
  const href = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { month: fullYear ? "all" : month?.month_start, year: isAdmin && year !== defaultYear ? String(year) : undefined, q: q || undefined, ...over };
    for (const [k, v] of Object.entries(all)) if (v && k !== "tags") p.set(k, v);
    for (const t of "tags" in over ? (over.tags ? over.tags.split(",") : []) : tags) p.append("tag", t);
    const qs = p.toString();
    return `/cards${qs ? `?${qs}` : ""}`;
  };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const viewName = fullYear ? `All of ${year}` : month ? monthName(month.month_start) : "this month";

  return (
    <AppShell profile={profile}>
      <main className="mx-auto flex max-w-[1296px] flex-col gap-6 px-4 py-8 sm:px-8">
        <div className="flex flex-wrap items-center gap-3.5">
          <h1 className="text-[30px] font-extrabold tracking-tight">Tally Cards</h1>
          {fullYear && <Pill>Full Year</Pill>}
          {month && <Pill>{month.status === "open" ? "Open" : month.status === "in_audit" ? "In Audit" : "Finalized"}</Pill>}
          <div className="flex-1" />
          {canEnter && <Link href="/cards/new" className={ui.primary}>+ New Tally Card</Link>}
        </div>

        {months.length > 0 && (
          <section className={`${ui.card} flex flex-wrap items-end justify-between gap-4 p-5`}>
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 text-[12px] font-extrabold tracking-[0.06em] text-[#5B5F66]">ENTRY MONTH, {year}</div>
              <nav aria-label="Month" className="grid min-w-[320px] grid-cols-6 gap-1.5 sm:grid-cols-12">
                {SHORT.map((label, i) => {
                  const m = byMonth.get(i + 1);
                  if (!m) return <span key={label} aria-disabled className="rounded-lg bg-[#F5F5F6] py-2 text-center text-[13px] font-semibold text-[#B8BBC2]">{label}</span>;
                  const on = m.month_start === month?.month_start;
                  return (
                    <Link key={label} href={href({ month: m.month_start, page: undefined })} aria-current={on ? "page" : undefined}
                      className={`rounded-lg py-2 text-center text-[13px] font-bold ${on ? "bg-[#111214] !text-white" : "border border-[#CFD1D6] bg-white !text-[#3A3D42] hover:border-[#111214]"}`}>
                      {label}
                    </Link>
                  );
                })}
              </nav>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {isAdmin && (
                <Link href={href({ month: fullYear ? months[0]?.month_start : "all", page: undefined })} aria-pressed={fullYear}
                  className={`rounded-lg px-4 py-2 text-[13px] font-bold ${fullYear ? "bg-[#C8173F] !text-white" : "border border-[#CFD1D6] bg-white !text-[#3A3D42] hover:border-[#111214]"}`}>
                  Full Year
                </Link>
              )}
              {isAdmin && years.length > 1 && <YearSelect years={years} year={year} />}
            </div>
          </section>
        )}

        <form action="/cards" method="get" role="search" className="flex flex-wrap items-center gap-2.5">
          {fullYear && <input type="hidden" name="month" value="all" />}
          {!fullYear && month && <input type="hidden" name="month" value={month.month_start} />}
          {isAdmin && year !== defaultYear && <input type="hidden" name="year" value={year} />}
          <label className="relative min-w-[260px] flex-1">
            <span className="sr-only">Search Tally Cards</span>
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8E929A" strokeWidth="2.2" strokeLinecap="round" className="absolute left-3.5 top-1/2 -translate-y-1/2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input name="q" defaultValue={q} autoComplete="off" placeholder="Search by business, contract number or salesperson" className={`${ui.input} !pl-10`} />
          </label>
          <button className={ui.dark}>Search</button>
          {q && <Link href={href({ q: undefined, page: undefined })} className="text-sm font-semibold !text-[#C8173F] hover:underline">Clear Search</Link>}
          {tags.map((t) => <input key={t} type="hidden" name="tag" value={t} />)}
        </form>

        <div role="group" aria-label="Tags" className="-mt-2 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[12px] font-extrabold tracking-[0.06em] text-[#5B5F66]">TAGS</span>
          {TAGS.map((t) => {
            const on = tags.includes(t.key);
            const next = on ? tags.filter((k) => k !== t.key) : [...tags, t.key];
            return (
              <Link key={t.key} href={href({ tags: next.join(","), page: undefined })} aria-pressed={on}
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${on ? "bg-[#111214] !text-white" : "border border-[#CFD1D6] bg-white !text-[#3A3D42] hover:border-[#111214]"}`}>
                {t.label}
              </Link>
            );
          })}
          {tags.length > 0 && <Link href={href({ tags: "", page: undefined })} className="ml-1 text-[13px] font-semibold !text-[#C8173F] hover:underline">Clear Tags</Link>}
        </div>

        <section className={`${ui.card} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EEEFF1] px-6 py-5">
            <div>
              <h2 className="text-xl font-extrabold">{fullYear ? `All of ${year}` : month ? monthName(month.month_start) : "Tally Cards"}</h2>
              {(q || tags.length > 0) && <p className="mt-0.5 text-[13px] text-[#5B5F66]">{[q ? `Matching “${q}”` : "", tags.length ? `Tagged ${TAGS.filter((t) => tags.includes(t.key)).map((t) => t.label).join(" + ")}` : ""].filter(Boolean).join(" · ")}</p>}
            </div>
            <div className="flex flex-wrap gap-2.5">
              {[["Cards", total.toLocaleString("en-US")], ["Points", totalPoints.toLocaleString("en-US")], ["New Logos", newLogos.toLocaleString("en-US")]].map(([label, n]) => (
                <div key={label} className="min-w-[96px] rounded-xl bg-[#F5F5F6] px-4 py-2">
                  <div className="text-xl font-extrabold tabular-nums">{n}</div>
                  <div className="text-xs font-semibold text-[#5B5F66]">{label}</div>
                </div>
              ))}
            </div>
          </div>
          {rows.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#5B5F66]">{q || tags.length ? `No tally cards in ${viewName} match.` : `No tally cards in ${viewName} yet.`}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EEEFF1] bg-[#FAFAFB] text-xs font-extrabold tracking-[0.06em] text-[#5B5F66]">
                    <th className="px-5 py-3">BUSINESS</th>
                    {fullYear && <th className="px-3 py-3">ENTRY MONTH</th>}
                    <th className="px-3 py-3">REP</th>
                    {dealerships.size > 1 && <th className="px-3 py-3">DEALERSHIP</th>}
                    <th className="px-3 py-3">SOLD</th>
                    <th className="px-3 py-3">TYPE</th>
                    <th className="px-3 py-3">POINTS</th>
                    <th className="px-3 py-3 text-right">TCV</th>
                    <th className="px-5 py-3">FLAGS</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const rep = r.reps as unknown as { first_name: string; last_name: string };
                    return (
                      <tr key={r.id} className="border-b border-[#EEEFF1] last:border-0 hover:bg-[#FAFAFB] [&>td]:align-top [&>td]:py-3.5">
                        <td className="px-5 py-3 font-bold"><Link href={`/cards/${r.id}`} className="!text-[#111214] hover:!text-[#C8173F]">{r.business_name}</Link></td>
                        {fullYear && <td className="px-3 py-3 text-[#5B5F66]">{new Date(`${r.entry_month}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}</td>}
                        <td className="px-3 py-3">{rep.first_name} {rep.last_name}</td>
                        {dealerships.size > 1 && <td className="px-3 py-3 text-[#5B5F66]">{(r.dealerships as unknown as { name: string }).name}</td>}
                        <td className="px-3 py-3 tabular-nums text-[#5B5F66]">{new Date(`${r.sale_date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</td>
                        <td className="px-3 py-3">
                          <span className="flex flex-wrap gap-1.5">
                            <Pill tone={r.customer_type === "new_logo" ? "dark" : r.customer_type === "residential" ? "outline" : "light"}>{TYPE_LABELS[r.customer_type as CustomerType]}</Pill>
                            {r.addendum && <Pill tone="outline">Addendum</Pill>}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          {r.points > 0 ? <Pill tone="green">{r.points} {r.points === 1 ? "pt" : "pts"}</Pill> : <Pill tone="light">No Points</Pill>}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{money(Number(r.tcv))}</td>
                        <td className="px-5 py-3">
                          <span className="flex flex-wrap gap-1.5">
                            {!r.submitted && <Pill tone="outline">Draft</Pill>}
                            {r.is_late_entry && <Pill tone="crimson">Late Entry</Pill>}
                            {r.term_months < 12 && <Pill tone="amber">Under 12 Months</Pill>}
                            {similar.has(r.id) && <Pill tone="amber">Similar Name</Pill>}
                            {r.customer_type === "new_logo" && !r.addendum && !r.is_new_logo && r.term_months >= 12 && <Pill tone="amber">Not Counted as New Logo</Pill>}
                            {needsUpload(r.customer_type as CustomerType, Number(r.tcv)) && r.tally_card_files.length === 0 && <Pill tone="amber">Needs PDF</Pill>}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-[#EEEFF1] px-5 py-3 text-sm">
              <span className="text-[#5B5F66]">Showing {(pageNo - 1) * PAGE_SIZE + 1} to {Math.min(pageNo * PAGE_SIZE, total)} of {total.toLocaleString("en-US")}</span>
              <span className="flex gap-2">
                {pageNo > 1 && <Link href={href({ page: String(pageNo - 1) })} className="font-semibold !text-[#C8173F] hover:underline">← Previous</Link>}
                {pageNo < pages && <Link href={href({ page: String(pageNo + 1) })} className="font-semibold !text-[#C8173F] hover:underline">Next →</Link>}
              </span>
            </nav>
          )}
        </section>
      </main>
    </AppShell>
  );
}
