import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type BoardRow, type CronusRow } from "@/lib/boards";
import { LeaderboardView, TABS } from "./leaderboard-view";

export const instant = false;

export default async function LeaderboardsPage({ searchParams }: { searchParams: Promise<{ board?: string; month?: string; scope?: string }> }) {
  const profile = await requireUser();
  const sp = await searchParams;
  const supabase = await createClient();
  const isAdmin = profile.preset === "super_admin";

  const { data: monthRows } = await supabase.from("months").select("month_start, status").order("month_start", { ascending: false }).limit(36);
  // Everyone sees finalized months. The super admin can also preview a month that is still open or in audit.
  const visible = ((monthRows ?? []) as { month_start: string; status: string }[]).filter((m) => m.status === "finalized" || isAdmin);
  // Only the current year is offered. (If this year has nothing yet, as in early January, the latest year with results is used.)
  const thisYear = Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }).slice(0, 4));
  const year = visible.some((m) => Number(m.month_start.slice(0, 4)) === thisYear) ? thisYear : Number(visible[0]?.month_start.slice(0, 4) ?? thisYear);
  const months = visible.filter((m) => Number(m.month_start.slice(0, 4)) === year);
  const month = months.find((m) => m.month_start === sp.month) ?? months.find((m) => m.status === "finalized") ?? months[0];
  const { data: secAccess } = await supabase.rpc("securitas_access");
  const national = sp.scope === "national" && secAccess === true;
  const securitas = (sp.scope === "securitas" && secAccess === true) || national;
  const scopeKey = national ? "national" : securitas ? "securitas" : "";
  const tabs = securitas ? TABS.filter((t) => t.key !== "cronus") : TABS;
  const tab = tabs.find((t) => t.key === sp.board) ?? tabs[0]!;
  const preview = Boolean(month && month.status !== "finalized");

  let rows: BoardRow[] = [], cronus: CronusRow[] = [];
  if (month) {
    if (tab.key === "cronus") {
      const { data } = await supabase.rpc("cronus_trip", { p_month: month.month_start });
      cronus = (data ?? []) as CronusRow[];
    } else {
      const { data } = await supabase.rpc(national ? "national_board" : securitas ? "securitas_board" : "board", { p_kind: tab.group === "ytd" ? "ytd" : "month", p_month: month.month_start });
      rows = (data ?? []) as BoardRow[];
    }
  }
  const href = (board: string, m = month?.month_start, scope = scopeKey) => `/leaderboards?board=${board}${m ? `&month=${m}` : ""}${scope ? `&scope=${scope}` : ""}`;

  return (
    <AppShell profile={profile}>
      <main className="mx-auto flex max-w-[1296px] flex-col gap-6 px-4 py-8 sm:px-8">
        <LeaderboardView tab={tab} tabs={tabs} year={year} months={months} month={month} rows={rows} cronus={cronus} mine={profile.rep_id}
          securitas={securitas} national={national} hasSecuritasAccess={secAccess === true} preview={preview} href={href} />
      </main>
    </AppShell>
  );
}
