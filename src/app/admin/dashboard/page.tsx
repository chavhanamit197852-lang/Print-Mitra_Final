"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Download, LogOut, RefreshCw, ShieldCheck } from "lucide-react";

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

function money(value: number) {
  return value.toLocaleString("en-IN", { style: "currency", currency: "INR" });
}

function RecordTable({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: string[];
  rows: React.ReactNode[][];
}) {
  return (
    <div>
      <h3 className="text-lg font-bold text-gray-900">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-10 text-sm text-gray-500">No records found.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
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
  const [shopForm, setShopForm] = useState({ name: "", address: "", image_url: "" });
  const [keeperForm, setKeeperForm] = useState({ name: "", email: "", password: "", shop_id: "" });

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

  const loadRecords = useCallback(async (nextTab: AdminTab) => {
    if (nextTab === "overview") return;
    setRecordLoading(true);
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
      if (nextTab === "shops") {
        const shopsResponse = await fetch("/api/admin/shops", { cache: "no-store" });
        const shopsResult = await shopsResponse.json();
        if (shopsResponse.ok) {
          setRecords((previous) => ({ ...previous, shops: shopsResult.shops || [] }));
        }
        const shopkeepersResponse = await fetch("/api/admin/shopkeepers", { cache: "no-store" });
        const shopkeepersResult = await shopkeepersResponse.json();
        if (shopkeepersResponse.ok) {
          setRecords((previous) => ({ ...previous, shopkeepers: shopkeepersResult.shopkeepers || [] }));
        }
      }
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

  async function updateRecord(endpoint: string, body: Record<string, unknown>, nextTab = tab) {
    setRecordError("");
    if (!window.confirm("Confirm this sensitive admin action?")) return;
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Update failed.");
      await loadRecords(nextTab);
      await load();
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : "Update failed.");
    }
  }

  async function createRecord(endpoint: string, body: Record<string, unknown>, nextTab: AdminTab) {
    setRecordError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not create record.");
      await loadRecords(nextTab);
      await load();
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : "Could not create record.");
    }
  }

  function editShop(shop: Record<string, unknown>) {
    const name = window.prompt("Shop name", String(shop.name || ""));
    if (!name) return;
    const address = window.prompt("Shop address", String(shop.address || "")) || "";
    const imageUrl = window.prompt("Shop image URL", String(shop.image_url || "")) || "";
    void updateRecord("/api/admin/shops", {
      id: shop.id,
      name,
      address,
      image_url: imageUrl,
      is_active: Boolean(shop.is_active),
      is_open: Boolean(shop.is_open),
    }, "shops");
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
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
      setAnalyticsLoading(false);
    }
  }, [analyticsDays, router]);

  useEffect(() => {
    if (tab !== "overview") return;
    const timer = window.setTimeout(() => void loadAnalytics(), 0);
    return () => window.clearTimeout(timer);
  }, [loadAnalytics, tab]);

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.replace("/admin/login");
    router.refresh();
  }

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-gray-50 text-gray-500">Loading admin dashboard...</main>;

  return (
    <main className="min-h-screen bg-[#f7f8fa]">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-orange-50 p-3 text-[#f28c28]"><ShieldCheck size={22} /></div>
            <div><h1 className="font-bold text-gray-900">PrintMitra Admin</h1><p className="text-xs text-gray-500">Platform control center</p></div>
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
            <h2 className="text-3xl font-bold text-gray-900">Platform overview</h2>
            <p className="mt-2 text-sm text-gray-500">Live figures from the PrintMitra database.</p>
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
                          <span className="hidden text-[10px] text-gray-500 group-hover:block">{day.orders}</span>
                          <div className="w-full max-w-8 rounded-t-md bg-[#F28C28] transition hover:bg-[#142B4A]" style={{ height: `${height}%` }} />
                          <span className="max-w-12 truncate text-[9px] text-gray-400">{String(day.date).slice(5)}</span>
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
                      <form onSubmit={(event) => { event.preventDefault(); void createRecord("/api/admin/shops", shopForm, "shops"); setShopForm({ name: "", address: "", image_url: "" }); }} className="mb-6 grid gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
                        <input required maxLength={160} value={shopForm.name} onChange={(event) => setShopForm({ ...shopForm, name: event.target.value })} placeholder="New shop name" className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" />
                        <input maxLength={500} value={shopForm.address} onChange={(event) => setShopForm({ ...shopForm, address: event.target.value })} placeholder="Address" className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" />
                        <input type="url" maxLength={1000} value={shopForm.image_url} onChange={(event) => setShopForm({ ...shopForm, image_url: event.target.value })} placeholder="Shop image URL" className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" />
                        <button className="rounded-lg bg-[#142B4A] px-4 py-2 text-sm font-semibold text-white">Create shop</button>
                      </form>
                      <RecordTable title="Managed shops" columns={["Shop", "Address", "Orders", "Revenue", "Action"]} rows={(records.shops || []).map((item) => {
                        const shop = item as Record<string, unknown>;
                        return [String(shop.name), String(shop.address || "—"), String(shop.orders), money(Number(shop.revenue || 0)), <span key="action" className="flex gap-2"><button onClick={() => editShop(shop)} className="rounded-lg bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">Edit</button><button onClick={() => void updateRecord("/api/admin/shops", { id: shop.id, name: shop.name, address: shop.address || "", image_url: shop.image_url || "", is_active: !Boolean(shop.is_active), is_open: Boolean(shop.is_open) })} className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700">{shop.is_active ? "Suspend" : "Activate"}</button></span>];
                      })} />

                      <div className="mt-10 border-t border-gray-100 pt-8">
                        <form onSubmit={(event) => { event.preventDefault(); void createRecord("/api/admin/shopkeepers", keeperForm, "shops"); setKeeperForm({ name: "", email: "", password: "", shop_id: "" }); }} className="mb-6 grid gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
                          <input required maxLength={255} value={keeperForm.name} onChange={(event) => setKeeperForm({ ...keeperForm, name: event.target.value })} placeholder="Name" className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" />
                          <input required type="email" maxLength={320} value={keeperForm.email} onChange={(event) => setKeeperForm({ ...keeperForm, email: event.target.value })} placeholder="Email" className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" />
                          <input required minLength={12} type="password" value={keeperForm.password} onChange={(event) => setKeeperForm({ ...keeperForm, password: event.target.value })} placeholder="Password (12+ chars)" className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" />
                          <select required value={keeperForm.shop_id} onChange={(event) => setKeeperForm({ ...keeperForm, shop_id: event.target.value })} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
                            <option value="">Select shop</option>
                            {(records.shops || []).map((item) => <option key={String((item as Record<string, unknown>).id)} value={String((item as Record<string, unknown>).id)}>{String((item as Record<string, unknown>).name)}</option>)}
                          </select>
                          <button className="rounded-lg bg-[#142B4A] px-4 py-2 text-sm font-semibold text-white sm:col-span-2 lg:col-span-4">Create approved shopkeeper</button>
                        </form>
                        <RecordTable title="Shopkeeper accounts" columns={["Name", "Email", "Shop", "Status", "Action"]} rows={(records.shopkeepers || []).map((item) => {
                          const keeper = item as Record<string, unknown>;
                          const approved = keeper.approval_status === "Approved";
                          return [String(keeper.name), String(keeper.email), String(keeper.shop_name), String(keeper.approval_status), <button key="action" onClick={() => void updateRecord("/api/admin/shopkeepers", { id: keeper.id, approval_status: approved ? "Suspended" : "Approved", is_active: !approved, reason: approved ? "Suspended by administrator." : "" })} className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700">{approved ? "Suspend" : "Approve"}</button>];
                        })} />
                      </div>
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
                        return [String(log.action), `${log.entity_type} ${log.entity_id || ""}`, String(log.admin_name), String(log.reason || "—"), String(log.created_at)];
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