import { monthLabel } from "@/lib/boards";
import { wholeDollars } from "@/lib/cards";
import type { Bar, Insights } from "@/lib/report-charts";

const CRIMSON = "#C8173F";
const INK = "#111214";
const GRAY = "#B8BBC2";
const shortMonth = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
const num = (n: number) => n.toLocaleString("en-US");

function Panel({ title, sub, children, wide }: { title: string; sub?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`rounded-[18px] border border-[#E6E7EA] bg-white p-5 ${wide ? "lg:col-span-2" : ""}`}>
      <h3 className="text-[15px] font-extrabold">{title}</h3>
      {sub && <p className="mt-0.5 text-xs text-[#5B5F66]">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Columns by month. Only the highest and the latest month carry a number; every column has a tooltip. */
function Columns({ data, fmt, name }: { data: Bar[]; fmt: (n: number) => string; name: string }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const peak = data.findIndex((d) => d.value === max);
  return (
    <div role="img" aria-label={`${name} by month: ${data.map((d) => `${monthLabel(d.label)} ${fmt(d.value)}`).join(", ")}`}>
      <div className="flex h-[170px] items-end gap-1.5 border-b border-[#E6E7EA]">
        {data.map((d, i) => {
          const h = Math.max(2, Math.round((d.value / max) * 140));
          const show = i === peak || i === data.length - 1;
          return (
            <div key={d.label} title={`${monthLabel(d.label)}: ${fmt(d.value)}`} className="flex min-w-0 flex-1 flex-col items-center justify-end">
              <span className={`mb-1 whitespace-nowrap text-[11px] font-bold tabular-nums ${show ? "text-[#111214]" : "invisible"}`}>{fmt(d.value)}</span>
              <div style={{ height: h, background: CRIMSON }} className="w-full max-w-6 rounded-t-[4px]" />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {data.map((d) => <span key={d.label} className="min-w-0 flex-1 text-center text-[11px] font-semibold text-[#5B5F66]">{shortMonth(d.label)}</span>)}
      </div>
    </div>
  );
}

/** Horizontal bars, largest first, the value at the tip of each bar. */
function Bars({ data, fmt, color = CRIMSON }: { data: Bar[]; fmt: (n: number) => string; color?: string }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <ol className="flex flex-col gap-2.5">
      {data.map((d) => (
        <li key={d.label} title={`${d.label}: ${fmt(d.value)}`} className="grid grid-cols-[minmax(90px,38%)_1fr] items-center gap-3 sm:grid-cols-[minmax(120px,32%)_1fr]">
          <span className="truncate text-[13px] font-semibold text-[#3A3D42]">{d.label}</span>
          <span className="flex items-center gap-2">
            <span style={{ width: `${Math.max(1.5, (d.value / max) * 100)}%`, background: color }} className="block h-[18px] min-w-1 rounded-r-[4px]" />
            <span className="whitespace-nowrap text-[13px] font-extrabold tabular-nums">{fmt(d.value)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** One bar split by share, with a 2px gap between segments and the counts in the legend. */
function Mix({ data }: { data: Bar[] }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const colors: Record<string, string> = { "Existing": INK, "New Logo": CRIMSON, "Residential": GRAY };
  return (
    <div>
      <div role="img" aria-label={`Cards by customer type: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`} className="flex h-6 gap-0.5 overflow-hidden rounded-md">
        {data.map((d) => <span key={d.label} title={`${d.label}: ${num(d.value)} cards`} style={{ width: `${(d.value / total) * 100}%`, background: colors[d.label] }} className="block" />)}
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2.5 text-[13px]">
            <span aria-hidden style={{ background: colors[d.label] }} className="size-3 shrink-0 rounded-[3px]" />
            <span className="flex-1 font-semibold text-[#3A3D42]">{d.label}</span>
            <span className="font-extrabold tabular-nums">{num(d.value)}</span>
            <span className="w-12 text-right tabular-nums text-[#5B5F66]">{Math.round((d.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] border border-[#E6E7EA] bg-white px-4 py-3">
      <div className="text-2xl font-extrabold tabular-nums">{value}</div>
      <div className="text-xs font-semibold text-[#5B5F66]">{label}</div>
    </div>
  );
}

/** The charts at the top of Reports. They follow whatever filters are chosen. */
export function ReportCharts({ data }: { data: Insights }) {
  const t = data.totals;
  if (t.cards === 0) return null;
  const multiMonth = data.rmrByMonth.length > 1;
  return (
    <section aria-label="Charts" className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Cards" value={num(t.cards)} />
        <Tile label="RMR" value={wholeDollars(t.rmr)} />
        <Tile label="Install" value={wholeDollars(t.install)} />
        <Tile label="New Logos" value={num(t.newLogos)} />
        <Tile label="Sonitrol Points" value={num(t.points)} />
        <Tile label="Late Entries" value={num(t.late)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {multiMonth && <Panel title="RMR by Month" sub="Counted RMR, the same way the leaderboards count it. Last 12 months in this report."><Columns data={data.rmrByMonth} fmt={wholeDollars} name="RMR" /></Panel>}
        {multiMonth && <Panel title="New Logos by Month" sub="Cards counted as a new logo."><Columns data={data.newLogosByMonth} fmt={num} name="New logos" /></Panel>}
        {multiMonth && <Panel title="Install by Month" sub="Counted install dollars." wide><Columns data={data.installByMonth} fmt={wholeDollars} name="Install" /></Panel>}
        {data.topReps.length > 0 && <Panel title="Top Salespeople" sub="By counted RMR. Top 10 in this report."><Bars data={data.topReps} fmt={wholeDollars} /></Panel>}
        {data.dealerships.length > 1 && <Panel title="Dealerships" sub="By counted RMR."><Bars data={data.dealerships} fmt={wholeDollars} /></Panel>}
        <Panel title="Customer Mix" sub="Cards by customer type."><Mix data={data.mix} /></Panel>
        {data.sources.length > 0 && <Panel title="Lead Sources" sub="Cards by lead source. A card can have several."><Bars data={data.sources} fmt={num} /></Panel>}
      </div>
    </section>
  );
}
