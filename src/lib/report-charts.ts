import type { ReportRow } from "@/lib/reports";

export type ChartRow = Pick<ReportRow, "entry_month" | "dealership" | "rep" | "customer_type" | "term_months" | "install_amount" | "rmr_amount" | "points" | "is_new_logo" | "is_late_entry" | "lead_sources">;
export const CHART_COLUMNS = "entry_month, dealership, rep, customer_type, term_months, install_amount, rmr_amount, points, is_new_logo, is_late_entry, lead_sources";

export type Bar = { label: string; value: number; note?: string };

/** The same rule as the leaderboards: RMR and install only count on contracts of 12 months or more, and not on residential. */
const counted = (r: ChartRow) => r.term_months >= 12 && r.customer_type !== "residential";
const sum = (rows: ChartRow[], f: (r: ChartRow) => number) => rows.reduce((s, r) => s + f(r), 0);
const rmr = (r: ChartRow) => (counted(r) ? Number(r.rmr_amount) : 0);
const install = (r: ChartRow) => (counted(r) ? Number(r.install_amount) : 0);

function group(rows: ChartRow[], key: (r: ChartRow) => string, value: (r: ChartRow) => number): Bar[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + value(r));
  return [...m.entries()].map(([label, v]) => ({ label, value: v }));
}

export type Insights = {
  totals: { cards: number; rmr: number; install: number; newLogos: number; points: number; late: number };
  rmrByMonth: Bar[]; newLogosByMonth: Bar[]; installByMonth: Bar[];
  topReps: Bar[]; dealerships: Bar[];
  mix: Bar[]; sources: Bar[];
};

/** Everything the report charts show, worked out from the rows the filters returned. */
export function insights(rows: ChartRow[]): Insights {
  const byMonth = (value: (r: ChartRow) => number) =>
    group(rows, (r) => r.entry_month, value).sort((a, b) => a.label.localeCompare(b.label)).slice(-12);
  const sources = new Map<string, number>();
  for (const r of rows) for (const s of (r.lead_sources ?? "").split(", ").filter(Boolean)) sources.set(s, (sources.get(s) ?? 0) + 1);
  const top = (b: Bar[], n: number) => b.sort((a, c) => c.value - a.value || a.label.localeCompare(c.label)).slice(0, n);
  const TYPES: Record<string, string> = { existing: "Existing", new_logo: "New Logo", residential: "Residential" };
  return {
    totals: { cards: rows.length, rmr: sum(rows, rmr), install: sum(rows, install), newLogos: rows.filter((r) => r.is_new_logo).length, points: sum(rows, (r) => r.points), late: rows.filter((r) => r.is_late_entry).length },
    rmrByMonth: byMonth(rmr), installByMonth: byMonth(install), newLogosByMonth: byMonth((r) => (r.is_new_logo ? 1 : 0)),
    topReps: top(group(rows, (r) => r.rep, rmr).filter((b) => b.value > 0), 10),
    dealerships: top(group(rows, (r) => r.dealership, rmr), 30),
    mix: ["existing", "new_logo", "residential"].map((t) => ({ label: TYPES[t]!, value: rows.filter((r) => r.customer_type === t).length })).filter((b) => b.value > 0),
    sources: top([...sources.entries()].map(([label, value]) => ({ label, value })), 8),
  };
}
