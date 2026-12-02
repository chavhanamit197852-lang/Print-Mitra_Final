"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Download, Eye, ImageOff, LogOut, Pencil, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { formatUtcDateTime } from "@/lib/date-format";

type DashboardData = {
  students: number;
  shops: { total?: number; active?: number };
  shopkeepers: number;
  applicationsPending: number;
  orders: Record<string, number>;
  completedRevenue: number;
  recentApplications: Array<{
    id: number;
    shop_name: string;
    contact_name: string;
    email: string;
    status: string;
    created_at: string;
  }>;
};

type AdminTab = "overview" | "shops" | "users" | "orders" | "audit" | "support" | "changeRequests";
type AnalyticsData = {
  daily: Array<{ date: string; orders: number | string; revenue: number | string }>;
  statuses: Array<{ status: string; total: number | string }>;
  shops: Array<{ shop_name: string; orders: number | string; revenue: number | string }>;
  users: Array<{ date: string; users: number | string }>;
  periods: { daily_revenue?: number | string; weekly_revenue?: number | string; monthly_revenue?: number | string };
};

type AdminShop = {
  id: number | string;
  name: string;
  address: string | null;
  image_url: string | null;
  is_active: boolean | number | string;
  is_open: boolean | number | string;
  shopkeeper_id: number | string | null;
  shopkeeper_name: string | null;
  shopkeeper_email: string | null;
  shopkeeper_active: boolean | number | string | null;
  shopkeeper_status: string | null;
  status: "Active" | "Suspended" | "Pending";
  orders: number | string;
};

type CleanupSummary = {
  considered: number;
  deleted: number;
  missing: number;
  failed: number;
};

function isCleanupSummary(value: unknown): value is CleanupSummary {
  if (!value || typeof value !== "object") return false;
  const summary = value as Record<string, unknown>;
  return ["considered", "deleted", "missing", "failed"].every(
    (key) => Number.isInteger(summary[key]) && Number(summary[key]) >= 0
  );
}

function getHttpUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function money(value: number) {
  return value.toLocaleString("en-IN", { style: "currency", currency: "INR" });
}

function ShopThumbnail({ url, name }: { url: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  const imageUrl = getHttpUrl(url);

  if (!imageUrl || failed) {
    return (
      <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-gray-50 text-gray-400">
        <ImageOff size={17} />
      </div>
    );
  }

  return (
    <Image
      src={imageUrl}
      alt={`${name} shop`}
      width={64}
      height={48}
      unoptimized
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-12 w-16 shrink-0 rounded-lg border border-gray-200 bg-gray-50 object-cover"
    />
  );
}

function RecordTable({
  title,
  columns,
  rows,
  minWidth = 700,
}: {
  title: string;
  columns: string[];
  rows: React.ReactNode[][];
  minWidth?: number;
}) {
  return (
    <div>
      <h3 className="text-lg font-bold text-gray-900">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-10 text-sm text-gray-500">No records found.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm" style={{ minWidth }}>
            <thead className="text-xs uppercase text-gray-400">
              <tr>{columns.map((column) => <th key={column} className="px-3 py-3">{column}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((row, index) => (
                <tr key={index} className="hover:bg-gray-50">
                  {row.map((cell, cellIndex) => <td key={cellIndex} className="px-3 py-3 text-gray-700">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<AdminTab>("overview");
  const [records, setRecords] = useState<Record<string, unknown[]>>({});
  const [recordLoading, setRecordLoading] = useState(false);
  const [recordError, setRecordError] = useState("");
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const [shopForm, setShopForm] = useState({ name: "", address: "", image_url: "", owner_name: "", owner_email: "", owner_password: "" });
  const [shopFormOpen, setShopFormOpen] = useState(false);
  const [shopCreating, setShopCreating] = useState(false);
  const [shopSearch, setShopSearch] = useState("");
  const [viewingShop, setViewingShop] = useState<AdminShop | null>(null);
  const [editingShop, setEditingShop] = useState<AdminShop | null>(null);
  const [shopEditForm, setShopEditForm] = useState({ name: "", address: "", image_url: "" });
  const [ownerShop, setOwnerShop] = useState<AdminShop | null>(null);
  const [ownerForm, setOwnerForm] = useState({ name: "", email: "", password: "" });
  const [ownerCreating, setOwnerCreating] = useState(false);
  const [cleanupRunning, setCleanupRunning] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState("");
  const [cleanupError, setCleanupError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/admin/dashboard", { cache: "no-store" });
      const result = await response.json();
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok) throw new Error(result.error || "Could not load dashboard.");
      setData(result.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dashboard.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadRecords = useCallback(async (nextTab: AdminTab, showLoading = true) => {
    if (nextTab === "overview") return;
    if (showLoading) setRecordLoading(true);
    setRecordError("");
    const endpoint: Record<Exclude<AdminTab, "overview">, string> = {
      shops: "/api/admin/shops",
      users: "/api/admin/users",
      orders: "/api/admin/orders",
      audit: "/api/admin/audit-logs",
      support: "/api/admin/complaints",
      changeRequests: "/api/admin/change-requests",
    };
    const key: Record<Exclude<AdminTab, "overview">, string> = {
      shops: "shops",
      users: "users",
      orders: "orders",
      audit: "logs",
      support: "complaints",
      changeRequests: "requests",
    };
    try {
      const response = await fetch(endpoint[nextTab], { cache: "no-store" });
      const result = await response.json();
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok) throw new Error(result.error || "Could not load records.");
      setRecords((previous) => ({ ...previous, [key[nextTab]]: result[key[nextTab]] || result.orders || [] }));
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : "Could not load records.");
    } finally {
      setRecordLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadRecords(tab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadRecords, tab]);

  async function updateRecord(endpoint: string, body: Record<string, unknown>, nextTab = tab): Promise<boolean> {
    setRecordError("");
    if (!window.confirm("Confirm this sensitive admin action?")) return false;
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Update failed.");
      await loadRecords(nextTab, false);
      await load();
      return true;
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : "Update failed.");
      return false;
    }
  }

  async function createShop() {
    setRecordError("");
    setShopCreating(true);
    try {
      const response = await fetch("/api/admin/shops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...shopForm,
          name: shopForm.name.trim(),
          address: shopForm.address.trim(),
          image_url: shopForm.image_url.trim(),
          owner_name: shopForm.owner_name.trim(),
          owner_email: shopForm.owner_email.trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not create record.");
      setShopForm({ name: "", address: "", image_url: "", owner_name: "", owner_email: "", owner_password: "" });
      setShopFormOpen(false);
      await loadRecords("shops", false);
      await load();
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : "Could not create shop.");
    } finally {
      setShopCreating(false);
    }
  }

  async function saveShopEdit() {
    if (!editingShop) return;
    const updated = await updateRecord("/api/admin/shops", {
      action: "edit",
      id: editingShop.id,
      name: shopEditForm.name.trim(),
      address: shopEditForm.address.trim(),
      image_url: shopEditForm.image_url.trim(),
    }, "shops");
    if (updated) setEditingShop(null);
  }

  async function createOwnerForShop() {
    if (!ownerShop) return;
    setOwnerCreating(true);
    setRecordError("");
    try {
      const response = await fetch("/api/admin/shopkeepers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shop_id: ownerShop.id,
          name: ownerForm.name.trim(),
          email: ownerForm.email.trim(),
          password: ownerForm.password,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not assign shopkeeper owner.");
      setOwnerShop(null);
      setOwnerForm({ name: "", email: "", password: "" });
      await loadRecords("shops", false);
      await load();
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : "Could not assign shopkeeper owner.");
    } finally {
      setOwnerCreating(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const loadAnalytics = useCallback(async (showLoading = true) => {
    if (showLoading) setAnalyticsLoading(true);
    setAnalyticsError("");
    try {
      const response = await fetch(`/api/admin/analytics?days=${analyticsDays}`, { cache: "no-store" });
      const result = await response.json();
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok) throw new Error(result.error || "Could not load analytics.");
      setAnalytics(result);
    } catch (err) {
      setAnalyticsError(err instanceof Error ? err.message : "Could not load analytics.");
    } finally {
      if (showLoading) setAnalyticsLoading(false);
    }
  }, [analyticsDays, router]);

  useEffect(() => {
    if (tab !== "overview") return;
    const timer = window.setTimeout(() => void loadAnalytics(), 0);
    return () => window.clearTimeout(timer);
  }, [loadAnalytics, tab]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void load();
      if (tab === "overview") void loadAnalytics(false);
      else void loadRecords(tab, false);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [load, loadAnalytics, loadRecords, tab]);

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.replace("/admin/login");
    router.refresh();
  }

  async function runDocumentCleanup() {
    if (
      !window.confirm(
        "Remove expired document files? Active orders and print jobs will be protected, and order history will remain."
      )
    ) {
      return;
    }

    setCleanupRunning(true);
    setCleanupMessage("");
    setCleanupError("");
    try {
      const response = await fetch("/api/admin/document-cleanup", {
        method: "POST",
      });
      const result: unknown = await response.json();
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok) {
        const message =
          result && typeof result === "object" && "error" in result
            ? String(result.error)
            : "Document cleanup failed.";
        throw new Error(message);
      }
      const summary =
        result && typeof result === "object" && "summary" in result
          ? result.summary
          : null;
      if (!isCleanupSummary(summary)) {
        throw new Error("The cleanup service returned an invalid result.");
      }
      setCleanupMessage(
        `Checked ${summary.considered} documents: ${summary.deleted} deleted, ${summary.missing} already missing, ${summary.failed} failed and will be retried during the next cleanup.`
      );
    } catch (err) {
      setCleanupError(err instanceof Error ? err.message : "Document cleanup failed.");
    } finally {
      setCleanupRunning(false);
    }
  }

  const shopSearchTerm = shopSearch.trim().toLowerCase();
  const shopRows = (records.shops || []) as AdminShop[];
  const visibleShops = shopRows.filter((shop) =>
    [shop.name, shop.address, shop.shopkeeper_name, shop.shopkeeper_email]
      .some((value) => String(value || "").toLowerCase().includes(shopSearchTerm)),
  );

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-gray-50 text-gray-500">Loading admin dashboard...</main>;

  return (
    <main className="min-h-screen bg-[#f7f8fa]">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
          <div className="flex items-center gap-3">
            <Image src="/images/logo.png" alt="PrintMitra" width={150} height={72} className="h-12 w-auto object-contain sm:h-14" priority />
            <div><h1 className="font-bold text-gray-900">Admin</h1><p className="text-xs text-gray-500">Platform control center</p></div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void load()} className="rounded-xl border border-gray-200 bg-white p-3 text-gray-600"><RefreshCw size={17} /></button>
            <button onClick={() => void logout()} className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-600"><LogOut size={16} /> Logout</button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {error && <div className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {data && (
          <>
            <nav className="mb-8 flex gap-2 overflow-x-auto rounded-2xl bg-white p-2 shadow-sm">
              {([
                ["overview", "Overview"],
                ["shops", "Shops & shopkeepers"],
                ["users", "Students"],
                ["orders", "All orders"],
                ["audit", "Audit log"],
                ["support", "Support"],
                ["changeRequests", "Change requests"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTab(value)}
                  className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold ${
                    tab === value ? "bg-[#142B4A] text-white" : "text-gray-500 hover:bg-gray-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
            {tab === "overview" && <>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-3xl font-bold text-gray-900">Platform overview</h2>
                <p className="mt-2 text-sm text-gray-500">Live figures from the PrintMitra database.</p>
              </div>
              <button
                type="button"
                onClick={() => void runDocumentCleanup()}
                disabled={cleanupRunning}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F28C28] px-4 py-2.5 font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Trash2 size={16} />
                {cleanupRunning ? "Cleaning expired files..." : "Run document cleanup"}
              </button>
            </div>
            {cleanupMessage && (
              <p role="status" className="mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">
                {cleanupMessage}
              </p>
            )}
            {cleanupError && (
              <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {cleanupError}
              </p>
            )}
            <section className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Students", data.students],
                ["Active shops", data.shops.active || 0],
                ["Shopkeepers", data.shopkeepers],
                ["Pending applications", data.applicationsPending],
                ["Pending orders", data.orders.Pending || 0],
                ["Completed orders", data.orders.Completed || 0],
                ["Rejected orders", data.orders.Rejected || 0],
                ["Completed revenue", money(data.completedRevenue)],
              ].map(([label, value]) => <div key={String(label)} className="rounded-2xl bg-white p-5 shadow-sm"><p className="text-sm text-gray-500">{label}</p><p className="mt-3 text-2xl font-bold text-gray-900">{value}</p></div>)}
            </section>
            </>}
            {tab === "overview" && <section className="mt-8 space-y-6">
              <div className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Performance analytics</h3>
                  <p className="mt-1 text-sm text-gray-500">Order activity and completed revenue over time.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[7, 30, 90].map((days) => (
                    <button key={days} type="button" onClick={() => setAnalyticsDays(days)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${analyticsDays === days ? "bg-[#142B4A] text-white" : "bg-gray-100 text-gray-600"}`}>
                      {days} days
                    </button>
                  ))}
                  <Link href="/api/admin/orders/export" className="flex items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700">
                    <Download size={14} /> Export CSV
                  </Link>
                </div>
              </div>
              {analyticsError && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{analyticsError}</p>}
              {analyticsLoading || !analytics ? <div className="rounded-2xl bg-white p-10 text-center text-sm text-gray-500 shadow-sm">Loading analytics...</div> : (
                <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
                  <div className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
                    <h3 className="text-lg font-bold text-gray-900">Daily activity</h3>
                    <div className="mt-6 flex h-56 items-end gap-1 overflow-x-auto border-b border-l border-gray-100 px-2 pb-0">
                      {analytics.daily.length === 0 ? <p className="m-auto text-sm text-gray-500">No orders in this period.</p> : analytics.daily.map((day) => {
                        const max = Math.max(...analytics.daily.map((entry) => Number(entry.orders)), 1);
                        const height = Math.max(8, (Number(day.orders) / max) * 100);
                        return <div key={String(day.date)} className="group flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-2" title={`${day.date}: ${day.orders} orders`}>
                          <span className="hidden text-xs text-gray-500 group-hover:block">{day.orders}</span>
                          <div className="w-full max-w-8 rounded-t-md bg-[#F28C28] transition hover:bg-[#142B4A]" style={{ height: `${height}%` }} />
                          <span className="max-w-12 truncate text-xs text-gray-500">{String(day.date).slice(5)}</span>
                        </div>;
                      })}
                    </div>
                    <div className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
                      <h3 className="text-lg font-bold text-gray-900">Revenue periods</h3>
                      <div className="mt-5 grid grid-cols-3 gap-3 text-center">
                        {[["Daily", analytics.periods.daily_revenue], ["Weekly", analytics.periods.weekly_revenue], ["Monthly", analytics.periods.monthly_revenue]].map(([label, value]) => <div key={String(label)} className="rounded-xl bg-orange-50 p-3"><p className="text-xs text-gray-500">{label}</p><p className="mt-1 text-sm font-bold text-gray-900">{money(Number(value || 0))}</p></div>)}
                      </div>
                      <h3 className="mt-6 text-lg font-bold text-gray-900">New users</h3>
                      <div className="mt-4 flex h-24 items-end gap-1">
                        {analytics.users.map((entry) => <div key={String(entry.date)} title={`${entry.date}: ${entry.users} users`} className="flex-1 rounded-t bg-[#142B4A]" style={{ height: `${Math.max(8, Number(entry.users) * 25)}%` }} />)}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
                    <h3 className="text-lg font-bold text-gray-900">Order status</h3>
                    <div className="mt-5 space-y-4">
                      {analytics.statuses.map((status) => {
                        const total = analytics.statuses.reduce((sum, item) => sum + Number(item.total), 0) || 1;
                        const percentage = (Number(status.total) / total) * 100;
                        return <div key={status.status}><div className="flex justify-between text-sm"><span className="text-gray-600">{status.status}</span><span className="font-semibold text-gray-900">{status.total}</span></div><div className="mt-2 h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full bg-[#142B4A]" style={{ width: `${percentage}%` }} /></div></div>;
                      })}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-white p-5 shadow-sm lg:col-span-2 sm:p-6">
                    <h3 className="text-lg font-bold text-gray-900">Top shops by completed revenue</h3>
                    <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="text-xs uppercase text-gray-400"><tr><th className="py-3">Shop</th><th>Orders</th><th>Revenue</th></tr></thead><tbody className="divide-y divide-gray-100">{analytics.shops.map((shop) => <tr key={shop.shop_name}><td className="py-3 font-semibold text-gray-800">{shop.shop_name}</td><td>{shop.orders}</td><td>{money(Number(shop.revenue))}</td></tr>)}</tbody></table></div>
                  </div>
                </div>
              )}
              <div className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
              <h3 className="text-lg font-bold text-gray-900">Recent shop applications</h3>
              {data.recentApplications.length === 0 ? <p className="mt-5 text-sm text-gray-500">No applications yet.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="text-xs uppercase text-gray-400"><tr><th className="py-3">Shop</th><th>Applicant</th><th>Email</th><th>Status</th></tr></thead><tbody className="divide-y divide-gray-100">{data.recentApplications.map((application) => <tr key={application.id}><td className="py-3 font-semibold">{application.shop_name}</td><td>{application.contact_name}</td><td>{application.email}</td><td>{application.status}</td></tr>)}</tbody></table></div>}
              </div>
            </section>}

            {tab !== "overview" && (
              <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm sm:p-6">
                {recordError && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{recordError}</p>}
                {recordLoading ? <p className="py-12 text-center text-sm text-gray-500">Loading records...</p> : (
                  <>
                    {tab === "shops" && (
                      <>
                        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <h2 className="text-xl font-bold text-gray-900">Shops & shopkeepers</h2>
                            <p className="mt-1 text-sm text-gray-500">Each shop and its owner are managed together.</p>
                          </div>
                          <button type="button" onClick={() => { setRecordError(""); setShopFormOpen(true); }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#142B4A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#203b60]">
                            <Plus size={16} /> Create Shop
                          </button>
                        </div>
                        <label className="mb-4 flex max-w-xl items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-gray-400">
                          <Search size={17} />
                          <input value={shopSearch} onChange={(event) => setShopSearch(event.target.value)} placeholder="Search shop, owner or email" className="w-full bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-400" />
                        </label>
                        <div className="overflow-x-auto rounded-xl border border-gray-100">
                          <table className="w-full text-left text-sm" style={{ minWidth: 1120 }}>
                            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                              <tr>
                                {["Shop", "Shopkeeper (Owner)", "Email", "Shop Image URL", "Status", "Total Orders", "Actions"].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 bg-white">
                              {visibleShops.map((shop) => {
                                const active = shop.status === "Active";
                                const imageUrl = getHttpUrl(shop.image_url);
                                return (
                                  <tr key={shop.id} className="align-middle hover:bg-gray-50/70">
                                    <td className="px-4 py-3.5">
                                      <span className="font-semibold text-gray-900">{shop.name}</span>
                                      <span className="mt-1 block max-w-52 truncate text-xs text-gray-500">{shop.address || "Location not provided"}</span>
                                    </td>
                                    <td className="px-4 py-3.5 font-medium text-gray-800">{shop.shopkeeper_name || <span className="text-gray-400">Owner account missing</span>}</td>
                                    <td className="px-4 py-3.5 text-gray-600">{shop.shopkeeper_email || "—"}</td>
                                    <td className="px-4 py-3.5">
                                      <div className="flex items-center gap-2.5">
                                        <ShopThumbnail key={`${shop.id}-${shop.image_url || ""}`} url={shop.image_url} name={shop.name} />
                                        {imageUrl ? <a href={imageUrl} target="_blank" rel="noreferrer" className="max-w-36 truncate text-xs font-medium text-blue-700 hover:underline">Open image URL</a> : <span className="text-xs text-gray-400">No valid image URL</span>}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3.5">
                                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${shop.status === "Active" ? "bg-green-50 text-green-700" : shop.status === "Suspended" ? "bg-gray-100 text-gray-600" : "bg-orange-50 text-orange-700"}`}>{shop.status}</span>
                                    </td>
                                    <td className="px-4 py-3.5 font-semibold text-gray-800">{Number(shop.orders || 0)}</td>
                                    <td className="px-4 py-3.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <button type="button" onClick={() => setViewingShop(shop)} aria-label={`View ${shop.name}`} className="inline-flex items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-200"><Eye size={13} /> View</button>
                                        <button type="button" onClick={() => { setShopEditForm({ name: shop.name, address: shop.address || "", image_url: shop.image_url || "" }); setEditingShop(shop); }} aria-label={`Edit ${shop.name}`} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"><Pencil size={13} /> Edit</button>
                                        {shop.shopkeeper_id ? (
                                          <button type="button" onClick={() => void updateRecord("/api/admin/shops", { action: "status", id: shop.id, is_active: !active }, "shops")} className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${active ? "bg-red-50 text-red-700 hover:bg-red-100" : "bg-green-50 text-green-700 hover:bg-green-100"}`}>{active ? "Suspend" : "Activate"}</button>
                                        ) : (
                                          <button type="button" onClick={() => { setRecordError(""); setOwnerForm({ name: "", email: "", password: "" }); setOwnerShop(shop); }} className="rounded-lg bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100">Assign Owner</button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                              {visibleShops.length === 0 && <tr><td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-500">{shopSearchTerm ? "No shops match your search." : "No registered shops yet."}</td></tr>}
                            </tbody>
                          </table>
                        </div>

                        {shopFormOpen && (
                          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#101b2a]/50 p-4">
                            <div role="dialog" aria-modal="true" aria-labelledby="create-shop-title" className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
                              <div className="mb-5 flex items-start justify-between gap-4">
                                <div><h3 id="create-shop-title" className="text-xl font-bold text-gray-900">Create Shop</h3><p className="mt-1 text-sm text-gray-500">Create the shop and its owner account together.</p></div>
                                <button type="button" onClick={() => setShopFormOpen(false)} aria-label="Close create shop form" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
                              </div>
                              {recordError && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{recordError}</p>}
                              <form onSubmit={(event) => { event.preventDefault(); void createShop(); }} className="grid gap-4 sm:grid-cols-2">
                                <label className="text-sm font-medium text-gray-700">Shop name<input required maxLength={160} value={shopForm.name} onChange={(event) => setShopForm({ ...shopForm, name: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <label className="text-sm font-medium text-gray-700">Shop address<input maxLength={500} value={shopForm.address} onChange={(event) => setShopForm({ ...shopForm, address: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <label className="text-sm font-medium text-gray-700 sm:col-span-2">Shop Image URL (optional)<input type="text" inputMode="url" maxLength={1000} value={shopForm.image_url} onChange={(event) => setShopForm({ ...shopForm, image_url: event.target.value })} placeholder="https://example.com/shop-image.jpg" className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <div className="border-t border-gray-100 pt-4 sm:col-span-2"><h4 className="font-semibold text-gray-900">Shopkeeper owner</h4><p className="mt-1 text-xs text-gray-500">The owner can sign in with these account details.</p></div>
                                <label className="text-sm font-medium text-gray-700">Owner name<input required maxLength={255} value={shopForm.owner_name} onChange={(event) => setShopForm({ ...shopForm, owner_name: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <label className="text-sm font-medium text-gray-700">Owner email<input required type="email" maxLength={320} value={shopForm.owner_email} onChange={(event) => setShopForm({ ...shopForm, owner_email: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <label className="text-sm font-medium text-gray-700 sm:col-span-2">Owner password<input required minLength={12} maxLength={128} type="password" value={shopForm.owner_password} onChange={(event) => setShopForm({ ...shopForm, owner_password: event.target.value })} autoComplete="new-password" className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /><span className="mt-1 block text-xs font-normal text-gray-500">Use 12–128 characters. The password is securely hashed and never displayed again.</span></label>
                                <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
                                  <button type="button" onClick={() => setShopFormOpen(false)} className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600">Cancel</button>
                                  <button type="submit" disabled={shopCreating} className="rounded-lg bg-[#142B4A] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{shopCreating ? "Creating..." : "Create Shop & Owner"}</button>
                                </div>
                              </form>
                            </div>
                          </div>
                        )}

                        {editingShop && (
                          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#101b2a]/50 p-4">
                            <div role="dialog" aria-modal="true" aria-labelledby="edit-shop-title" className="my-auto w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
                              <div className="mb-5 flex items-start justify-between"><div><h3 id="edit-shop-title" className="text-xl font-bold text-gray-900">Edit Shop</h3><p className="mt-1 text-sm text-gray-500">Update shop information.</p></div><button type="button" onClick={() => setEditingShop(null)} aria-label="Close edit shop form" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button></div>
                              {recordError && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{recordError}</p>}
                              <form onSubmit={(event) => { event.preventDefault(); void saveShopEdit(); }} className="space-y-4">
                                <label className="block text-sm font-medium text-gray-700">Shop name<input required maxLength={160} value={shopEditForm.name} onChange={(event) => setShopEditForm({ ...shopEditForm, name: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <label className="block text-sm font-medium text-gray-700">Shop address<input maxLength={500} value={shopEditForm.address} onChange={(event) => setShopEditForm({ ...shopEditForm, address: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <label className="block text-sm font-medium text-gray-700">Shop Image URL<input type="text" inputMode="url" maxLength={1000} value={shopEditForm.image_url} onChange={(event) => setShopEditForm({ ...shopEditForm, image_url: event.target.value })} placeholder="https://example.com/shop-image.jpg" className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingShop(null)} className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600">Cancel</button><button type="submit" className="rounded-lg bg-[#142B4A] px-4 py-2.5 text-sm font-semibold text-white">Save Changes</button></div>
                              </form>
                            </div>
                          </div>
                        )}

                        {viewingShop && (
                          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#101b2a]/50 p-4">
                            <div role="dialog" aria-modal="true" aria-labelledby="view-shop-title" className="my-auto w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
                              <div className="mb-5 flex items-start justify-between"><div><h3 id="view-shop-title" className="text-xl font-bold text-gray-900">{viewingShop.name}</h3><p className="mt-1 text-sm text-gray-500">Shop and owner details</p></div><button type="button" onClick={() => setViewingShop(null)} aria-label="Close shop details" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button></div>
                              <div className="flex items-center gap-4 rounded-xl bg-gray-50 p-4"><ShopThumbnail key={`${viewingShop.id}-${viewingShop.image_url || ""}`} url={viewingShop.image_url} name={viewingShop.name} /><div className="min-w-0"><p className="truncate text-sm font-semibold text-gray-900">{viewingShop.name}</p><p className="mt-1 text-sm text-gray-500">{viewingShop.address || "Location not provided"}</p></div></div>
                              <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
                                <div><dt className="text-gray-500">Shopkeeper (Owner)</dt><dd className="mt-1 font-semibold text-gray-900">{viewingShop.shopkeeper_name || "Owner account missing"}</dd></div>
                                <div><dt className="text-gray-500">Registered email</dt><dd className="mt-1 break-all font-semibold text-gray-900">{viewingShop.shopkeeper_email || "—"}</dd></div>
                                <div><dt className="text-gray-500">Status</dt><dd className="mt-1 font-semibold text-gray-900">{viewingShop.status}</dd></div>
                                <div><dt className="text-gray-500">Total orders</dt><dd className="mt-1 font-semibold text-gray-900">{Number(viewingShop.orders || 0)}</dd></div>
                                <div className="col-span-2"><dt className="text-gray-500">Shop image URL</dt><dd className="mt-1 break-all font-medium text-blue-700">{getHttpUrl(viewingShop.image_url) || "Not provided"}</dd></div>
                              </dl>
                              <div className="mt-6 flex justify-end"><button type="button" onClick={() => setViewingShop(null)} className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600">Close</button></div>
                            </div>
                          </div>
                        )}

                        {ownerShop && (
                          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#101b2a]/50 p-4">
                            <div role="dialog" aria-modal="true" aria-labelledby="assign-owner-title" className="my-auto w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
                              <div className="mb-5 flex items-start justify-between"><div><h3 id="assign-owner-title" className="text-xl font-bold text-gray-900">Assign Shopkeeper Owner</h3><p className="mt-1 text-sm text-gray-500">Create an owner account for {ownerShop.name}.</p></div><button type="button" onClick={() => setOwnerShop(null)} aria-label="Close owner form" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button></div>
                              {recordError && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{recordError}</p>}
                              <form onSubmit={(event) => { event.preventDefault(); void createOwnerForShop(); }} className="space-y-4">
                                <label className="block text-sm font-medium text-gray-700">Owner name<input required maxLength={255} value={ownerForm.name} onChange={(event) => setOwnerForm({ ...ownerForm, name: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <label className="block text-sm font-medium text-gray-700">Owner email<input required type="email" maxLength={320} value={ownerForm.email} onChange={(event) => setOwnerForm({ ...ownerForm, email: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /></label>
                                <label className="block text-sm font-medium text-gray-700">Owner password<input required minLength={12} maxLength={128} type="password" autoComplete="new-password" value={ownerForm.password} onChange={(event) => setOwnerForm({ ...ownerForm, password: event.target.value })} className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2.5 font-normal outline-none focus:border-orange-400" /><span className="mt-1 block text-xs font-normal text-gray-500">12–128 characters; securely hashed and never displayed.</span></label>
                                <div className="flex justify-end gap-2"><button type="button" onClick={() => setOwnerShop(null)} className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600">Cancel</button><button type="submit" disabled={ownerCreating} className="rounded-lg bg-[#142B4A] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{ownerCreating ? "Assigning..." : "Create Owner Account"}</button></div>
                              </form>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                    {tab === "users" && (
                      <RecordTable title="Student accounts" columns={["Name", "Email", "Orders", "Status", "Action"]} rows={(records.users || []).map((item) => {
                        const user = item as Record<string, unknown>;
                        return [String(user.name), String(user.email), String(user.orders), user.is_active ? "Active" : "Suspended", <button key="action" onClick={() => void updateRecord("/api/admin/users", { id: user.id, is_active: !Boolean(user.is_active), reason: user.is_active ? "Suspended by administrator." : "" })} className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700">{user.is_active ? "Suspend" : "Restore"}</button>];
                      })} />
                    )}
                    {tab === "orders" && (
                      <RecordTable title="Platform orders" columns={["Order", "Student", "Shop", "Amount", "Status", "Action"]} rows={(records.orders || []).map((item) => {
                        const order = item as Record<string, unknown>;
                        return [`PM-${order.id}`, String(order.student_name || "—"), String(order.shop_name), money(Number(order.total_amount)), String(order.status), <button key="action" onClick={() => {
                          const nextStatus = window.prompt("New status: Pending, Completed, Rejected, or Expired", String(order.status));
                          if (!nextStatus) return;
                          const reason = window.prompt("Reason for this override");
                          if (reason) void updateRecord(`/api/admin/orders/${order.id}`, { status: nextStatus, reason }, "orders");
                        }} className="rounded-lg bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-700">Override</button>];
                      })} />
                    )}
                    {tab === "audit" && (
                      <RecordTable title="Administrative audit log" columns={["Action", "Entity", "Admin", "Reason", "Date"]} rows={(records.logs || []).map((item) => {
                        const log = item as Record<string, unknown>;
                        return [String(log.action), `${log.entity_type} ${log.entity_id || ""}`, String(log.admin_name), String(log.reason || "—"), formatUtcDateTime(String(log.created_at))];
                      })} />
                    )}
                    {tab === "support" && (
                      <RecordTable title="Student and shopkeeper complaints" columns={["Subject", "Reporter", "Description", "Status", "Action"]} rows={(records.complaints || []).map((item) => {
                        const complaint = item as Record<string, unknown>;
                        return [String(complaint.subject), String(complaint.student_email || complaint.shopkeeper_email || "—"), String(complaint.description), String(complaint.status), <button key="action" onClick={() => {
                          const resolution = window.prompt("Resolution");
                          if (resolution) void updateRecord("/api/admin/complaints", { id: complaint.id, status: "Resolved", resolution }, "support");
                        }} className="rounded-lg bg-green-50 px-2 py-1 text-xs font-semibold text-green-700">Resolve</button>];
                      })} />
                    )}
                    {tab === "changeRequests" && (
                      <RecordTable title="Shopkeeper change requests" columns={["Shop", "Shopkeeper", "Reason", "Status", "Action"]} rows={(records.requests || []).map((item) => {
                        const request = item as Record<string, unknown>;
                        return [String(request.shop_name), String(request.shopkeeper_email), String(request.reason), String(request.status), request.status === "Pending" ? <span key="action" className="flex gap-2"><button onClick={() => void updateRecord("/api/admin/change-requests", { id: request.id, status: "Approved", reason: "Approved by administrator." }, "changeRequests")} className="rounded-lg bg-green-50 px-2 py-1 text-xs font-semibold text-green-700">Approve</button><button onClick={() => void updateRecord("/api/admin/change-requests", { id: request.id, status: "Rejected", reason: "Rejected by administrator." }, "changeRequests")} className="rounded-lg bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">Reject</button></span> : "—"];
                      })} />
                    )}
                  </>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}