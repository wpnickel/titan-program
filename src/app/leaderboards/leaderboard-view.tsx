import Link from "next/link";
import { RankChip } from "@/components/boards";
import { Pill, ui } from "@/components/ui";
import { CATEGORIES, monthLabel, ordered, repName, type BoardRow, type CronusRow } from "@/lib/boards";

export const TABS = [
  ...CATEGORIES.map((c) => ({ key: c.key as string, label: c.title, group: "month" as const })),
  { key: "overall", label: "Overall", group: "month" as const },
  { key: "supreme", label: "Supreme Titan", group: "ytd" as const },
  { key: "cronus", label: "Cronus Trip", group: "ytd" as const },
];
export type Tab = (typeof TABS)[number];
export type MonthInfo = { month_start: string; status: string };

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Everything on the Leaderboards page below the menu. Takes plain data, so it can be shown with sample data too. */
export function LeaderboardView({ tab, tabs, year, months, month, rows, cronus, mine, securitas, national, hasSecuritasAccess, preview, href }: {
  tab: Tab; tabs: Tab[]; year: number; months: MonthInfo[]; month: MonthInfo | undefined; rows: BoardRow[]; cronus: CronusRow[];
  mine: string | null; securitas: boolean; national: boolean; hasSecuritasAccess: boolean; preview: boolean;
  href: (board: string, month?: string, scope?: string) => string;
}) {
  const scopeKey = national ? "national" : securitas ? "securitas" : "";
  const cat = CATEGORIES.find((c) => c.key === tab.key);
  const title = tab.key === "supreme" ? "Supreme Titan" : tab.key === "cronus" ? "Cronus Trip" : tab.key === "overall" ? "Overall" : cat!.title;
  const sub = !month ? "" : tab.group === "ytd"
    ? `Year to date, January through ${monthLabel(month.month_start)}`
    : `${monthLabel(month.month_start)}${tab.key === "overall" ? ": the four ranks added, lowest total leads" : ""}`;
  const available = new Map(months.map((m) => [Number(m.month_start.slice(5, 7)), m]));
  const groups = [
    { label: "By Month", items: tabs.filter((t) => t.group === "month") },
    { label: "Year to Date", items: tabs.filter((t) => t.group === "ytd") },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-3.5">
        <h1 className="text-[30px] font-extrabold tracking-tight">{national ? "National Accounts Leaderboards" : securitas ? "Securitas Leaderboards" : "Leaderboards"}</h1>
        {securitas && <Pill tone="dark">{national ? "National Accounts Only" : "Securitas Only"}</Pill>}
        {preview && <Pill tone="amber">Preview: this month is not finalized</Pill>}
        <div className="flex-1" />
        <Link href="/" className="text-sm font-semibold !text-[#C8173F] hover:underline">← Home</Link>
      </div>

      <section className={`${ui.card} flex flex-col gap-5 p-5 sm:p-6`}>
        {hasSecuritasAccess && (
          <div role="group" aria-label="Leaderboard Group" className="flex w-fit gap-1 rounded-xl bg-[#F0F0F2] p-1">
            {[{ key: "", label: "All Participants" }, { key: "securitas", label: "Securitas" }, { key: "national", label: "National Accounts" }].map((g) => (
              <Link key={g.key} href={href(tab.key === "cronus" && g.key ? "rmr" : tab.key, month?.month_start, g.key)}
                aria-current={scopeKey === g.key ? "page" : undefined}
                className={`rounded-[9px] px-4 py-1.5 text-sm font-bold ${scopeKey === g.key ? "bg-[#111214] !text-white" : "!text-[#3A3D42] hover:bg-white/70"}`}>
                {g.label}
              </Link>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-x-8 gap-y-4">
          {groups.map((g) => (
            <div key={g.label}>
              <div className="mb-1.5 text-[12px] font-extrabold tracking-[0.06em] text-[#5B5F66]">{g.label.toUpperCase()}</div>
              <nav aria-label={g.label} className="flex flex-wrap gap-1 rounded-xl bg-[#F0F0F2] p-1">
                {g.items.map((t) => (
                  <Link key={t.key} href={href(t.key)} aria-current={t.key === tab.key ? "page" : undefined}
                    className={`rounded-[9px] px-3.5 py-1.5 text-sm font-semibold ${t.key === tab.key ? "bg-[#111214] !text-white" : "!text-[#3A3D42] hover:bg-white/70"}`}>
                    {t.label}
                  </Link>
                ))}
              </nav>
            </div>
          ))}
        </div>

        {months.length > 0 && (
          <div>
            <div className="mb-1.5 text-[12px] font-extrabold tracking-[0.06em] text-[#5B5F66]">{(tab.group === "ytd" ? `THROUGH, ${year}` : `MONTH, ${year}`)}</div>
            <nav aria-label="Month" className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
              {SHORT.map((label, i) => {
                const m = available.get(i + 1);
                if (!m) return <span key={label} aria-disabled className="rounded-lg bg-[#F5F5F6] py-2 text-center text-[13px] font-semibold text-[#B8BBC2]">{label}</span>;
                const on = m.month_start === month?.month_start;
                return (
                  <Link key={label} href={href(tab.key, m.month_start)} aria-current={on ? "page" : undefined}
                    className={`rounded-lg py-2 text-center text-[13px] font-bold ${on ? "bg-[#C8173F] !text-white" : "border border-[#CFD1D6] bg-white !text-[#3A3D42] hover:border-[#111214]"}`}>
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </section>

      {!month ? (
        <section className={`${ui.card} p-8 text-center text-[15px] text-[#5B5F66]`}>
          There is nothing to show yet. Boards appear once the first month has been finalized.
        </section>
      ) : (
        <section className={`${ui.card} overflow-hidden`}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[#EEEFF1] px-6 py-5">
            <h2 className="text-2xl font-extrabold">{title}</h2>
            <span className="text-sm text-[#5B5F66]">{sub}</span>
          </div>
          <div className="overflow-x-auto">
            {tab.key === "cronus" ? (
              <Table head={["", "Rep", "Dealership", "Spot"]} right={[]}>
                {cronus.map((r) => (
                  <Row key={r.rep_id} mine={r.rep_id === mine} right={[]}
                    cells={[<RankChip key="r" rank={r.slot} size={30} medal={false} />, <Name key="n" r={r} mine={r.rep_id === mine} />, <Dealer key="d" name={r.dealership} />, <Pill key="s">{r.reason}</Pill>]} />
                ))}
              </Table>
            ) : cat ? (
              <Table head={["", "Rep", "Dealership", cat.title]} right={[3]}>
                {ordered(rows, cat.rank, true).map((r) => (
                  <Row key={r.rep_id} mine={r.rep_id === mine} right={[3]} muted={cat.rank(r) === null}
                    cells={[<RankChip key="r" rank={cat.rank(r)} size={30} />, <Name key="n" r={r} mine={r.rep_id === mine} />, <Dealer key="d" name={r.dealership} />,
                      <span key="v" className="text-base font-extrabold tabular-nums">{cat.fmt(cat.value(r))}</span>]} />
                ))}
              </Table>
            ) : (
              <Table head={["", "Rep", "Dealership", "Score", "RMR", "Install", "New logos", "Points"]} right={[3, 4, 5, 6, 7]} subhead="Rank in each category">
                {ordered(rows, (r) => r.overall_rank, true).map((r) => (
                  <Row key={r.rep_id} mine={r.rep_id === mine} right={[3, 4, 5, 6, 7]} muted={r.overall_rank === null}
                    cells={[<RankChip key="r" rank={r.overall_rank} size={30} />, <Name key="n" r={r} mine={r.rep_id === mine} />, <Dealer key="d" name={r.dealership} />,
                      <span key="s" className="text-base font-extrabold tabular-nums">{r.score ?? "–"}</span>,
                      ...[r.rmr_rank, r.install_rank, r.new_logo_rank, r.points_rank].map((n, i) => <span key={i} className="tabular-nums text-[#5B5F66]">{n ?? "–"}</span>)]} />
                ))}
              </Table>
            )}
          </div>
          <p className="border-t border-[#EEEFF1] bg-[#FAFAFB] px-6 py-3.5 text-xs leading-relaxed text-[#5B5F66]">
            {national
              ? "National Accounts salespeople compete only against each other, not in the main program. The winner of this competition (the year-to-date overall leader) takes the 10th spot on the Cronus Trip. A rep with nothing in a category has no rank there, and only reps ranked in all four categories are ranked overall."
              : tab.key === "cronus"
              ? "Ten spots from the year-to-date rankings: the Supreme Titan leader, the top 2 in each category, then the winner of the National Accounts competition. Anyone already picked is skipped."
              : "A rep with nothing in a category has no rank there. Ties are broken in the program's tie-breaker order, and reps still tied share the rank. Only reps ranked in all four categories are ranked overall."}
          </p>
        </section>
      )}
    </>
  );
}

function Name({ r, mine }: { r: { first_name: string; last_name: string }; mine: boolean }) {
  return <span className="inline-flex items-center gap-2 text-[15px] font-bold">{repName(r)}{mine && <Pill tone="crimson">You</Pill>}</span>;
}
const Dealer = ({ name }: { name: string }) => <span className="text-[#5B5F66]">{name}</span>;

function Table({ head, right, subhead, children }: { head: string[]; right: number[]; subhead?: string; children: React.ReactNode }) {
  return (
    <table className="w-full min-w-[560px] border-collapse text-sm">
      <thead>
        <tr className="bg-[#FAFAFB] text-left text-xs font-extrabold tracking-[0.06em] text-[#5B5F66]">
          {head.map((h, i) => <th key={i} scope="col" className={`px-4 py-3 ${i === 0 ? "w-16 pl-6" : ""} ${right.includes(i) ? "text-right" : ""}`}>{h.toUpperCase()}</th>)}
        </tr>
        {subhead && (
          <tr className="bg-[#FAFAFB] text-[11px] font-semibold text-[#8E929A]">
            <th colSpan={4} />
            <th colSpan={4} className="px-4 pb-2 text-right font-semibold">{subhead}</th>
          </tr>
        )}
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

function Row({ cells, mine, muted, right }: { cells: React.ReactNode[]; mine: boolean; muted?: boolean; right: number[] }) {
  return (
    <tr className={`border-t border-[#EEEFF1] ${mine ? "bg-[#FBE7EC]/60" : "hover:bg-[#FAFAFB]"} ${muted ? "text-[#8E929A]" : ""}`}>
      {cells.map((c, i) => <td key={i} className={`px-4 py-3 ${i === 0 ? "pl-6" : ""} ${right.includes(i) ? "text-right" : ""}`}>{c}</td>)}
    </tr>
  );
}
