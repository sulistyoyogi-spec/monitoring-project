import { auth, signOut } from "@/auth";
import { revalidatePath, unstable_cache } from "next/cache";
import DashboardClient, { type DashboardRow, type Forecast } from "@/app/dashboard-client";
import SyncButton from "@/app/sync-button";
import { GET as syncFromDrive } from "@/app/api/cron/sync/route";
import MonitorShell from "@/app/monitor-shell";

type ApiRow = DashboardRow & { payload: Record<string, unknown> };
async function query(path: string) {
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: process.env.SUPABASE_SECRET_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY!}` }, cache: "no-store" });
  if (!r.ok) throw new Error("Database dashboard tidak dapat dibaca.");
  return r.json();
}
async function queryAll(path: string) {
  const pageSize = 1000;
  const readPage = (from:number, count = false) => unstable_cache(async () => {
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: process.env.SUPABASE_SECRET_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY!}`, Range: `${from}-${from + pageSize - 1}`, ...(count ? {Prefer:"count=exact"} : {}) }, cache: "no-store" });
    if (!r.ok) throw new Error("Database dashboard tidak dapat dibaca.");
    const raw:ApiRow[] = await r.json();
    const fields = ["floorMarker","cancellationNote","deliveryActual","fgActual","spkFinished","approvalActual","approvalTarget","value","mainComponent","pe","pa","termPayment"] as const;
    const rows=raw.map(row => {
      const payload=row.payload||{};
      return {...row,payload:Object.fromEntries(fields.filter(key=>payload[key]!==undefined).map(key=>[key,payload[key]]))};
    });
    const countHeader = r.headers.get("content-range")?.split("/").pop();
    return {rows,total:countHeader && /^\d+$/.test(countHeader) ? Number(countHeader) : null};
  }, ["monitor-dashboard-page-v3",path,String(from),String(count)], {revalidate:60,tags:["monitor-dashboard"]})();
  const first = await readPage(0,true);
  const rows = first.rows;
  if (first.total !== null) {
    const total=first.total;
    for (let from=pageSize;from<total;from+=pageSize*5) {
      const offsets=Array.from({length:5},(_,i)=>from+i*pageSize).filter(offset=>offset<total);
      const pages=await Promise.all(offsets.map(offset=>readPage(offset)));
      for (const page of pages) rows.push(...page.rows);
    }
  } else if (rows.length === pageSize) {
    for (let from=pageSize;;from+=pageSize) {
      const page=await readPage(from);
      rows.push(...page.rows);
      if(page.rows.length<pageSize)break;
    }
  }
  return rows;
}
const dashboardSummary = unstable_cache(() => query("monitor_summary?id=eq.current&select=payload"), ["monitor-dashboard-summary-v3"], {revalidate:60,tags:["monitor-dashboard"]});
async function dashboardData() {
  const [summary, rows] = await Promise.all([
    dashboardSummary(),
    queryAll("project_rows?select=id,code,project,customer,pc,status,risk,delivery_target,payload&order=delivery_target.asc.nullslast,id.asc"),
  ]);
  return {summary: summary[0]?.payload ?? {}, rows};
}
const admins = () => new Set((process.env.ADMIN_EMAILS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean));

export default async function Dashboard() {
  const session = await auth(), email = session?.user?.email?.toLowerCase() || "", isAdmin = admins().has(email);
  async function refresh(_formData: FormData) {
    "use server";
    const active = await auth(), activeEmail = active?.user?.email?.toLowerCase() || "";
    if (!admins().has(activeEmail)) return;
    const result = await syncFromDrive(new Request("http://internal/api/cron/sync", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    if (!result.ok) throw new Error("Sinkronisasi data gagal.");
    revalidatePath("/");
  }
  const {summary:s,rows} = await dashboardData(), now = new Date(), fmtWib = (v: unknown) => new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(String(v))).replace(/:/g, ".") + " WIB", forecasts: Forecast[] = Array.isArray(s.forecasts) ? s.forecasts.filter((item: unknown): item is Forecast => Boolean(item) && typeof item === "object" && typeof (item as Forecast).label === "string" && Number.isFinite(Number((item as Forecast).production)) && Number.isFinite(Number((item as Forecast).spk)) && Number.isFinite(Number((item as Forecast).approval))).map((item: Forecast) => ({ ...item, year: Number(item.year) })).slice(0, 6) : [];
  return <main className="dashboard-main monitor-main">
    <header className="topbar dashboard-topbar">
      <div className="monitor-brand"><svg width="0" height="0" aria-hidden="true"><filter id="monitor-remove-blue" colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  2 1 -2 0 0"/></filter></svg><img src="/simetri-banner.png" alt="Simetri – Empowering the World"/></div>
      <div className="header-right"><div className="actions"><span className="dashboard-account">{session?.user?.email || ""}</span>{isAdmin ? <SyncButton action={refresh} /> : <a className="refresh" href="/">↻ Refresh</a>}<form action={async () => { "use server"; await signOut({ redirectTo: "/login" }); }}><button className="logout">Keluar</button></form></div><span className="sync-meta">{rows.length.toLocaleString("id-ID")} baris · {s.generatedAt ? fmtWib(s.generatedAt) : "belum tersedia"}</span></div>
    </header>
    <MonitorShell progress={s.progress ?? null} rows={rows} forecasts={forecasts} annualForecasts={Array.isArray(s.annualForecasts) ? s.annualForecasts.filter((entry: {year?:unknown}) => Number(entry?.year) >= Number(new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Jakarta",year:"numeric"}).format(now))) : []}><DashboardClient rows={rows} forecasts={forecasts} summary={s} userEmail="" detailBase="/project" /></MonitorShell>
  </main>;
}
