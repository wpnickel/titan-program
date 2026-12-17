"use client";

import { useRouter } from "next/navigation";

/** Super admin only: jump to another year of tally cards. */
export function YearSelect({ years, year }: { years: number[]; year: number }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-[13px] font-semibold text-[#5B5F66]">
      Year
      <select value={year} onChange={(e) => router.push(`/cards?year=${e.target.value}`)}
        className="h-10 cursor-pointer rounded-lg border border-[#CFD1D6] bg-white px-3 text-sm font-bold text-[#111214]">
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
  );
}
