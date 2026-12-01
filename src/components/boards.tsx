import Link from "next/link";
import { repName, type BoardRow, type Category, ordered } from "@/lib/boards";

const MEDALS = {
  1: { bg: "radial-gradient(circle at 30% 25%, #FFF8C9 0%, rgba(255,248,201,0) 38%), linear-gradient(145deg, #FBE27A 0%, #E7B422 30%, #B8860B 58%, #F4D56B 82%, #C99410 100%)", ring: "#9C7108", text: "#4A3300", delay: "0s", label: "1st place, gold" },
  2: { bg: "radial-gradient(circle at 30% 25%, #FFFFFF 0%, rgba(255,255,255,0) 40%), linear-gradient(145deg, #F7F9FB 0%, #C9CFD6 30%, #8E959D 58%, #E4E8EC 82%, #A7AEB6 100%)", ring: "#7A828B", text: "#23272D", delay: "0.7s", label: "2nd place, silver" },
  3: { bg: "radial-gradient(circle at 30% 25%, #FFE3C7 0%, rgba(255,227,199,0) 40%), linear-gradient(145deg, #F2B987 0%, #CD7F32 32%, #8A4F1C 60%, #E0A06A 84%, #A9641F 100%)", ring: "#7A4416", text: "#2E1706", delay: "1.4s", label: "3rd place, bronze" },
} as const;

/**
 * The round rank badge. 1st, 2nd and 3rd are shiny gold, silver and bronze medals with a light that sweeps across now and then
 * (still when the person has asked their device for less motion). Everyone else gets a plain light badge.
 * Pass medal={false} where the number is a slot, not a rank (the Cronus trip list).
 */
export function RankChip({ rank, size = 30, medal = true }: { rank: number | null; size?: number; medal?: boolean }) {
  const m = medal && (rank === 1 || rank === 2 || rank === 3) ? MEDALS[rank] : null;
  if (!m) {
    return (
      <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-full bg-[#F0F0F2] text-[13px] font-extrabold text-[#3A3D42]">
        {rank ?? "–"}
      </span>
    );
  }
  return (
    <span role="img" aria-label={m.label} style={{ width: size, height: size, background: m.bg, color: m.text, border: `1.5px solid ${m.ring}`, ["--medal-delay" as string]: m.delay }}
      className="medal flex shrink-0 items-center justify-center rounded-full text-[13px] font-black">
      <span className="relative z-10" style={{ textShadow: "0 1px 0 rgba(255,255,255,0.55)" }}>{rank}</span>
    </span>
  );
}

/** A category board on the landing page: the top 3 and a link to every rep. */
export function CategoryCard({ cat, rows, month, mine, scope }: { cat: Category; rows: BoardRow[]; month: string; mine: string | null; scope?: string }) {
  const top = ordered(rows, cat.rank).slice(0, 3);
  return (
    <article className="flex min-w-0 flex-col gap-3.5 rounded-[18px] border border-[#E6E7EA] bg-white p-[22px]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-bold tracking-[0.08em] text-[#C8173F]">{cat.tag}</div>
          <h2 className="mt-0.5 text-xl font-extrabold">{cat.title}</h2>
        </div>
        <Link href={`/leaderboards?board=${cat.key}&month=${month}${scope ? `&scope=${scope}` : ""}`} className="whitespace-nowrap text-[13px] font-semibold !text-[#C8173F] hover:underline">Full results →</Link>
      </div>
      {top.length === 0 ? (
        <p className="border-t border-[#EEEFF1] pt-3 text-sm text-[#5B5F66]">No one is ranked here yet.</p>
      ) : (
        <ol className="flex flex-col">
          {top.map((r) => (
            <li key={r.rep_id} className={`flex items-center gap-3 border-t border-[#EEEFF1] py-3 ${r.rep_id === mine ? "-mx-2 rounded-lg bg-[#FBE7EC]/60 px-2" : ""}`}>
              <RankChip rank={cat.rank(r)} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold">{repName(r)}</span>
                <span className="block truncate text-xs text-[#5B5F66]">{r.dealership}</span>
              </span>
              <span className="text-base font-extrabold tabular-nums">{cat.fmt(cat.value(r))}</span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

/** A ten-name list (Supreme Titan, Cronus Trip). */
export function NameList({ title, sub, href, items, mine, empty, medals = true }: {
  title: string; sub: string; href: string; items: { key: string; rank: number | null; name: string; note?: string; rep_id: string }[]; mine: string | null; empty: string; medals?: boolean;
}) {
  return (
    <article className="min-w-0 flex-[1_1_520px] rounded-[18px] border border-[#E6E7EA] bg-white p-[22px]">
      <div className="mb-2.5 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold">{title}</h2>
          <div className="mt-0.5 text-[13px] text-[#5B5F66]">{sub}</div>
        </div>
        <Link href={href} className="whitespace-nowrap text-[13px] font-semibold !text-[#C8173F] hover:underline">Full results →</Link>
      </div>
      {items.length === 0 ? (
        <p className="border-t border-[#EEEFF1] pt-3 text-sm text-[#5B5F66]">{empty}</p>
      ) : (
        <ol className="flex flex-wrap gap-x-8">
          {items.map((i) => (
            <li key={i.key} className={`flex min-w-[220px] flex-[1_1_220px] items-center gap-3 border-t border-[#EEEFF1] py-2.5 ${i.rep_id === mine ? "rounded-lg bg-[#FBE7EC]/60 px-2" : ""}`}>
              <RankChip rank={i.rank} size={28} medal={medals} />
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{i.name}</span>
                {i.note && <span className="block truncate text-xs text-[#5B5F66]">{i.note}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
