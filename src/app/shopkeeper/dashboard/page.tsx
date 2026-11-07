"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  Store,
  RefreshCw,
  LogOut,
  FileText,
  Layers3,
  Clock3,
  Search,
  CheckCircle2,
  X,
} from "lucide-react";

type Shopkeeper = {
  id: string;
  name: string;
  email: string;
  shopId: string;
  shopName: string;
};

type Order = {
  id: number | string;
  document: string | null;
  created_at: string;
  pages: number | string;
  copies: number | string;
  amount: number | string;
  status: "Pending" | "Completed" | "Rejected" | "Expired";
  expires_at: string;
  document_ids?: string | null;
  student_name?: string | null;
  student_email?: string | null;
  rejection_reason?: string | null;
};

type Pricing = {
  black_white_price: number | string;
  colour_price: number | string;
  premium_fee: number | string;
  spiral_binding_fee: number | string;
  stapling_fee: number | string;
  a3_multiplier: number | string;
  double_sided_multiplier: number | string;
  updated_at?: string;
};

type ShopTab = "orders" | "support" | "changes";

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function formatMoney(value: number | string) {
  return Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });
}

function statusClass(status: Order["status"]) {
  switch (status) {
    case "Completed":
      return "bg-green-50 text-green-700";
    case "Rejected":
      return "bg-red-50 text-red-700";
    case "Expired":
      return "bg-gray-100 text-gray-600";
    default:
      return "bg-orange-50 text-orange-700";
  }
}

export default function ShopkeeperDashboard() {
  const router = useRouter();

  const [shopkeeper, setShopkeeper] = useState<Shopkeeper | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<ShopTab>("orders");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [otpOrder, setOtpOrder] = useState<Order | null>(null);
  const [otp, setOtp] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [showRevenue, setShowRevenue] = useState(false);
  const [shopOpen, setShopOpen] = useState(true);
  const [complaint, setComplaint] = useState({ subject: "", description: "" });
  const [changeRequest, setChangeRequest] = useState({ name: "", address: "", image_url: "", reason: "" });

  const loadDashboard = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const meResponse = await fetch("/api/shopkeeper/me", { cache: "no-store" });

      if (meResponse.status === 401) {
        router.replace("/shopkeeper/login");
        return;
      }

      const meResult = await meResponse.json();

      if (!meResponse.ok || !meResult.shopkeeper) {
        throw new Error(meResult.error || "Could not verify shopkeeper account. Please sign in again.");
      }

      setShopkeeper(meResult.shopkeeper);

      const shopResponse = await fetch("/api/shopkeeper/shop", { cache: "no-store" });
      const shopResult = await shopResponse.json();
      if (shopResponse.ok && shopResult.shop) setShopOpen(Boolean(shopResult.shop.is_open));

      const pricingResponse = await fetch("/api/shopkeeper/pricing", { cache: "no-store" });
      const pricingResult = await pricingResponse.json();
      if (pricingResponse.ok && pricingResult.pricing) {
        setPricing(pricingResult.pricing);
      }

      const params = new URLSearchParams({ page: String(page) });
      if (statusFilter) params.set("status", statusFilter);
      if (search.trim()) params.set("search", search.trim());

      const ordersResponse = await fetch(`/api/shopkeeper/orders?${params}`, { cache: "no-store" });

      if (ordersResponse.status === 401) {
        router.replace("/shopkeeper/login");
        return;
      }

      const ordersResult = await ordersResponse.json();

      if (!ordersResponse.ok || !Array.isArray(ordersResult.orders)) {
        throw new Error(ordersResult.error || "Could not load orders.");
      }

      setOrders(ordersResult.orders);
      setTotalPages(Number(ordersResult.pagination?.totalPages || 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [page, router, search, statusFilter]);

  async function toggleShop() {
    const next = !shopOpen;
    if (!window.confirm(`Confirm ${next ? "opening" : "closing"} your shop?`)) return;
    const response = await fetch("/api/shopkeeper/shop", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_open: next }),
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error || "Could not update shop status.");
      return;
    }
    setShopOpen(next);
  }

  async function submitComplaint() {
    const response = await fetch("/api/support/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(complaint),
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error || "Could not submit complaint.");
      return;
    }
    setComplaint({ subject: "", description: "" });
    setError("");
    alert("Complaint sent to the administrator.");
  }

  async function submitChangeRequest() {
    const response = await fetch("/api/shopkeeper/change-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changeRequest),
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error || "Could not submit change request.");
      return;
    }
    setChangeRequest({ name: "", address: "", image_url: "", reason: "" });
    setError("Change request sent to the administrator.");
  }

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void loadDashboard();
    }, 0);

    return () => {
      window.clearTimeout(initialLoad);
    };
  }, [loadDashboard]);

  async function handleLogout() {
    try {
      await fetch("/api/shopkeeper/logout", { method: "POST" });
    } finally {
      router.replace("/shopkeeper/login");
      router.refresh();
    }
  }

  async function completeOrder() {
    if (!otpOrder) return;
    setActionLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/shopkeeper/orders/${otpOrder.id}/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ otp }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not complete order.");

      if (otpOrder.document_ids) {
        for (const documentId of otpOrder.document_ids.split(",")) {
          const fileResponse = await fetch(`/api/shopkeeper/documents/${documentId}`);
          if (!fileResponse.ok) continue;
          const blob = await fileResponse.blob();
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `printmitra-${otpOrder.id}-${documentId}`;
          link.click();
          URL.revokeObjectURL(url);
        }
      }

      setOtpOrder(null);
      setOtp("");
      await loadDashboard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete order.");
    } finally {
      setActionLoading(false);
    }
  }

  async function savePricing() {
    if (!pricing) return;
    setPricingSaving(true);
    setError("");

    try {
      const response = await fetch("/api/shopkeeper/pricing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          black_white_price: Number(pricing.black_white_price),
          colour_price: Number(pricing.colour_price),
          premium_fee: Number(pricing.premium_fee),
          spiral_binding_fee: Number(pricing.spiral_binding_fee),
          stapling_fee: Number(pricing.stapling_fee),
          a3_multiplier: Number(pricing.a3_multiplier),
          double_sided_multiplier: Number(pricing.double_sided_multiplier),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not update pricing.");
      setPricingOpen(false);
      await loadDashboard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update pricing.");
    } finally {
      setPricingSaving(false);
    }
  }

  const pendingOrders = orders.filter((order) => order.status === "Pending").length;
  const completedOrders = orders.filter((order) => order.status === "Completed").length;
  const totalRevenue = orders
    .filter((order) => order.status === "Completed")
    .reduce((total, order) => total + Number(order.amount || 0), 0);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-sm font-medium text-gray-500">Loading shopkeeper dashboard...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f8fa]">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-3">
            <Image src="/images/logo.png" alt="PrintMitra" width={150} height={72} className="h-12 w-auto object-contain sm:h-14" priority />
            <div>
              <h1 className="text-lg font-bold text-gray-900">PrintMitra</h1>
              <p className="text-xs text-gray-500">Shopkeeper Portal</p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
            <button
              onClick={() => void toggleShop()}
              className={`flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold sm:flex-none sm:px-4 sm:text-sm ${shopOpen ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}
            >
              {shopOpen ? "Shop open" : "Shop closed"}
            </button>

            <button
              onClick={() => setPricingOpen(true)}
              disabled={!pricing}
              className="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 sm:flex-none sm:px-4 sm:text-sm"
            >
              Pricing
            </button>

            <button
              onClick={() => void loadDashboard(true)}
              disabled={refreshing}
              className="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 sm:flex-none sm:px-4 sm:text-sm"
            >
              <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
              Refresh
            </button>

            <button
              onClick={handleLogout}
              className="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 sm:flex-none sm:px-4 sm:text-sm"
            >
              <LogOut size={16} />
              Logout
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <section className="mb-8">
          <p className="text-sm font-medium text-[#f28c28]">Shop overview</p>
          <h2 className="mt-2 text-2xl font-bold text-gray-900 sm:text-3xl">
            Welcome, {shopkeeper?.name || "Shopkeeper"}
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-500">
            <Store size={16} />
            <span className="font-semibold text-gray-700">{shopkeeper?.shopName || "Assigned shop"}</span>
            <span>·</span>
            <span>{shopkeeper?.email}</span>
          </div>
        </section>

        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="mb-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-500">Total orders loaded</p>
              <FileText className="text-orange-500" size={20} />
            </div>
            <p className="mt-4 text-3xl font-bold text-gray-900">{orders.length}</p>
          </div>

          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-500">Pending orders</p>
              <Clock3 className="text-orange-500" size={20} />
            </div>
            <p className="mt-4 text-3xl font-bold text-gray-900">{pendingOrders}</p>
          </div>

          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-500">Completed orders</p>
              <Layers3 className="text-green-600" size={20} />
            </div>
            <p className="mt-4 text-3xl font-bold text-gray-900">{completedOrders}</p>
          </div>
        </section>

        <nav className="mb-6 grid grid-cols-1 gap-2 rounded-2xl bg-white p-2 shadow-sm min-[420px]:grid-cols-3">
          {([
            ["orders", "Print orders"],
            ["support", "Admin support"],
            ["changes", "Shop profile changes"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold sm:px-4 sm:text-sm ${
                tab === value ? "bg-[#142B4A] text-white" : "text-gray-500 hover:bg-gray-50"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {tab === "orders" && (
          <section className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            <div className="flex flex-col justify-between gap-2 border-b border-gray-100 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Recent print orders</h3>
                <p className="mt-1 text-sm text-gray-500">Orders assigned to your shop.</p>
              </div>
              <span className="text-xs font-medium text-gray-400">Latest 100 orders</span>
            </div>

            <div className="flex flex-col gap-3 border-b border-gray-100 bg-gray-50 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3">
                <Search size={16} className="shrink-0 text-gray-400" />
                <input
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search order, OTP, student or document"
                  className="h-10 w-full bg-transparent text-sm outline-none"
                />
              </label>
              <select
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-700"
              >
                <option value="">All statuses</option>
                <option value="Pending">Pending</option>
                <option value="Completed">Completed</option>
                <option value="Expired">Expired</option>
              </select>
            </div>

            {orders.length === 0 ? (
              <div className="px-5 py-16 text-center">
                <FileText size={34} className="mx-auto text-gray-300" />
                <h4 className="mt-4 font-semibold text-gray-800">No orders yet</h4>
                <p className="mt-1 text-sm text-gray-500">New orders for your shop will appear here.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="px-6 py-4">Order</th>
                      <th className="px-6 py-4">Documents</th>
                      <th className="px-6 py-4">Pages / Copies</th>
                      <th className="px-6 py-4">Amount</th>
                      <th className="px-6 py-4">Date</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4">Actions</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {orders.map((order) => (
                      <tr key={String(order.id)} className="hover:bg-gray-50">
                        <td className="px-6 py-4 text-sm font-bold text-gray-900">PM-{order.id}</td>

                        <td className="max-w-[260px] px-6 py-4">
                          <p className="truncate text-sm font-medium text-gray-800">{order.document || "Print order"}</p>
                          {order.document_ids && (
                            <div className="mt-1 flex flex-wrap gap-2">
                              {order.document_ids.split(",").map((documentId) => (
                                <a
                                  key={documentId}
                                  href={`/api/shopkeeper/documents/${documentId}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-xs font-semibold text-orange-600 hover:underline"
                                >
                                  Preview file
                                </a>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className="px-6 py-4 text-sm text-gray-600">
                          {Number(order.pages)} / {Number(order.copies)}
                        </td>

                        <td className="px-6 py-4 text-sm font-semibold text-gray-900">{formatMoney(order.amount)}</td>

                        <td className="px-6 py-4 text-sm text-gray-500">{formatDate(order.created_at)}</td>

                        <td className="px-6 py-4">
                          <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusClass(order.status)}`}>
                            {order.status}
                          </span>
                        </td>

                        <td className="px-6 py-4">
                          {order.status === "Pending" ? (
                            <button
                              type="button"
                              onClick={() => setOtpOrder(order)}
                              className="rounded-lg bg-green-50 px-3 py-2 text-xs font-semibold text-green-700 hover:bg-green-100"
                            >
                              Verify OTP
                            </button>
                          ) : (
                            <span className="text-xs text-gray-400">No actions</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-gray-100 px-5 py-4 sm:px-6">
                <p className="text-xs text-gray-500">Page {page} of {totalPages}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {tab === "support" && (
          <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="font-bold text-gray-900">Contact admin support</h3>
            <p className="mt-1 text-sm text-gray-500">Send a complaint or issue to the PrintMitra administrator.</p>
            <div className="mt-4 space-y-3">
              <input
                value={complaint.subject}
                onChange={(event) => setComplaint({ ...complaint, subject: event.target.value })}
                placeholder="Subject"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
              <textarea
                value={complaint.description}
                onChange={(event) => setComplaint({ ...complaint, description: event.target.value })}
                placeholder="Describe the issue"
                rows={4}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => void submitComplaint()}
                className="rounded-lg bg-[#142B4A] px-4 py-2 text-sm font-semibold text-white"
              >
                Send complaint
              </button>
            </div>
          </section>
        )}

        {tab === "changes" && (
          <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="font-bold text-gray-900">Request shop profile changes</h3>
            <p className="mt-1 text-sm text-gray-500">Changes take effect after the administrator approves them.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <input
                value={changeRequest.name}
                onChange={(event) => setChangeRequest({ ...changeRequest, name: event.target.value })}
                placeholder="New shop name"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
              <input
                value={changeRequest.address}
                onChange={(event) => setChangeRequest({ ...changeRequest, address: event.target.value })}
                placeholder="New address"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
              <input
                value={changeRequest.image_url}
                onChange={(event) => setChangeRequest({ ...changeRequest, image_url: event.target.value })}
                placeholder="New image URL"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
              <input
                required
                value={changeRequest.reason}
                onChange={(event) => setChangeRequest({ ...changeRequest, reason: event.target.value })}
                placeholder="Reason"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => void submitChangeRequest()}
              className="mt-3 rounded-lg bg-[#142B4A] px-4 py-2 text-sm font-semibold text-white"
            >
              Request approval
            </button>
          </section>
        )}
      </div>

      {otpOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 px-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">Verify collection OTP</h2>
              <button type="button" onClick={() => setOtpOrder(null)} className="text-gray-400">
                <X size={20} />
              </button>
            </div>
            <p className="mt-2 text-sm text-gray-500">Order PM-{otpOrder.id}</p>
            <input
              value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 4))}
              inputMode="numeric"
              maxLength={4}
              placeholder="4-digit OTP"
              className="mt-5 h-12 w-full rounded-xl border border-gray-200 px-4 text-center text-lg tracking-[0.4em] outline-none focus:border-orange-400"
            />
            <button
              type="button"
              disabled={otp.length !== 4 || actionLoading}
              onClick={() => void completeOrder()}
              className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-green-600 text-sm font-semibold text-white disabled:opacity-40"
            >
              <CheckCircle2 size={17} />
              {actionLoading ? "Verifying..." : "Complete order"}
            </button>
          </div>
        </div>
      )}

      {pricingOpen && pricing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 px-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Shop pricing</h2>
                <p className="mt-1 text-xs text-gray-500">Updates apply to new orders only.</p>
              </div>
              <button type="button" onClick={() => setPricingOpen(false)} className="text-gray-400">
                <X size={20} />
              </button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {([
                ["black_white_price", "Black & white rate"],
                ["colour_price", "Colour rate"],
                ["premium_fee", "Premium fee"],
                ["spiral_binding_fee", "Spiral binding fee"],
                ["stapling_fee", "Stapling fee"],
                ["a3_multiplier", "A3 multiplier"],
                ["double_sided_multiplier", "Double-sided multiplier"],
              ] as const).map(([field, label]) => (
                <label key={field} className="text-xs font-semibold text-gray-500">
                  {label}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={pricing[field]}
                    onChange={(event) =>
                      setPricing((current) => (current ? { ...current, [field]: event.target.value } : current))
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-gray-200 px-3 text-sm text-gray-800 outline-none focus:border-orange-400"
                  />
                </label>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3 text-sm">
              <span className="text-gray-500">Completed revenue</span>
              <span className="flex items-center gap-3">
                <span className="font-semibold text-gray-800">{showRevenue ? formatMoney(totalRevenue) : "••••"}</span>
                <button
                  type="button"
                  onClick={() => setShowRevenue((visible) => !visible)}
                  className="text-xs font-semibold text-orange-600"
                >
                  {showRevenue ? "Hide" : "Show"}
                </button>
              </span>
            </div>

            <button
              type="button"
              onClick={() => void savePricing()}
              disabled={pricingSaving}
              className="mt-5 h-11 w-full rounded-xl bg-[#f28c28] text-sm font-semibold text-white disabled:opacity-50"
            >
              {pricingSaving ? "Saving pricing..." : "Save pricing"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}