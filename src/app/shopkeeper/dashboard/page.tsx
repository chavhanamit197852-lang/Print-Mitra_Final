"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { formatUtcDateTime } from "@/lib/date-format";
import {
  Store,
  RefreshCw,
  LogOut,
  FileText,
  Layers3,
  Clock3,
  Search,
  Printer,
  X,
} from "lucide-react";
import type {
  PrinterConnection,
  PrintJobStatus,
} from "@/lib/printing/printer-service";

type Shopkeeper = {
  id: string;
  name: string;
  email: string;
  shopId: string;
  shopName: string;
};

type Order = {
  id: number | string;
  otp: string;
  amount: number | string;
  status: "Pending" | "Completed" | "Rejected" | "Expired";
};

type PrintSettings = {
  color: "Black & White" | "Colour";
  sides: "Single" | "Double-sided";
  paperSize: "A4" | "A3" | "Letter";
  orientation: "Portrait" | "Landscape";
  copies: number;
  pageRange: "All pages" | "Custom pages";
  customPageRange: string;
  quality: "Standard" | "Premium";
  binding: "None" | "Spiral" | "Stapling";
};

type OrderDocument = {
  id: number | string;
  file_name: string;
  mime_type: string;
  size_bytes: number | string;
  pages: number | string;
  dimensions: string;
  price: number | string;
  settings: PrintSettings;
  created_at: string;
};

type OrderDetails = {
  id: number | string;
  otp: string;
  student_name: string | null;
  total_amount: number | string;
  status: Order["status"];
  expires_at: string;
  created_at: string;
  completed_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
};

type PrintJobItem = {
  id: number | string;
  document_id: number | string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number | string;
  requested_copies: number;
  settings: PrintSettings;
  status: PrintJobStatus;
  failure_reason: string | null;
};

type PrintJob = {
  id: string;
  order_id: number | string;
  status: PrintJobStatus;
  progress_percent: number | null;
  status_message: string | null;
  failure_reason: string | null;
  printer_job_id: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  items: PrintJobItem[];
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
      return "bg-gray-100 text-gray-600";
    case "Expired":
      return "bg-gray-100 text-gray-600";
    default:
      return "bg-orange-50 text-orange-700";
  }
}

function printJobStatusClass(status: PrintJobStatus) {
  switch (status) {
    case "Printed":
      return "bg-green-50 text-green-700";
    case "Failed":
    case "Cancelled":
      return "bg-red-50 text-red-700";
    case "Printing":
      return "bg-blue-50 text-blue-700";
    default:
      return "bg-orange-50 text-orange-700";
  }
}

function describePrintSettings(settings: PrintSettings) {
  const pageRange = settings.pageRange === "Custom pages" ? settings.customPageRange : "All pages";
  return [
    `${settings.color}, ${settings.paperSize}, ${settings.sides}`,
    `${settings.orientation}, ${settings.quality}`,
    `${settings.copies} ${settings.copies === 1 ? "copy" : "copies"}`,
    `Pages ${pageRange}`,
    `Binding: ${settings.binding}`,
  ].join(" · ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === "string" && options.some((option) => option === value);
}

function isPrintSettings(value: unknown): value is PrintSettings {
  if (!isRecord(value)) return false;

  return (
    isOneOf(value.color, ["Black & White", "Colour"]) &&
    isOneOf(value.sides, ["Single", "Double-sided"]) &&
    isOneOf(value.paperSize, ["A4", "A3", "Letter"]) &&
    isOneOf(value.orientation, ["Portrait", "Landscape"]) &&
    typeof value.copies === "number" &&
    Number.isInteger(value.copies) &&
    isOneOf(value.pageRange, ["All pages", "Custom pages"]) &&
    typeof value.customPageRange === "string" &&
    isOneOf(value.quality, ["Standard", "Premium"]) &&
    isOneOf(value.binding, ["None", "Spiral", "Stapling"])
  );
}

function isOrderDetails(value: unknown): value is OrderDetails {
  if (!isRecord(value)) return false;

  return (
    (typeof value.id === "number" || typeof value.id === "string") &&
    typeof value.otp === "string" &&
    (typeof value.student_name === "string" || value.student_name === null) &&
    (typeof value.total_amount === "number" || typeof value.total_amount === "string") &&
    isOneOf(value.status, ["Pending", "Completed", "Rejected", "Expired"]) &&
    typeof value.expires_at === "string" &&
    typeof value.created_at === "string" &&
    (typeof value.completed_at === "string" || value.completed_at === null) &&
    (typeof value.rejected_at === "string" || value.rejected_at === null) &&
    (typeof value.rejection_reason === "string" || value.rejection_reason === null)
  );
}

function isOrderDocument(value: unknown): value is OrderDocument {
  if (!isRecord(value)) return false;

  return (
    (typeof value.id === "number" || typeof value.id === "string") &&
    typeof value.file_name === "string" &&
    typeof value.mime_type === "string" &&
    (typeof value.size_bytes === "number" || typeof value.size_bytes === "string") &&
    (typeof value.pages === "number" || typeof value.pages === "string") &&
    typeof value.dimensions === "string" &&
    (typeof value.price === "number" || typeof value.price === "string") &&
    isPrintSettings(value.settings) &&
    typeof value.created_at === "string"
  );
}

function isOrderDetailsResponse(
  value: unknown
): value is { order: OrderDetails; documents: OrderDocument[] } {
  return (
    isRecord(value) &&
    isOrderDetails(value.order) &&
    Array.isArray(value.documents) &&
    value.documents.every(isOrderDocument)
  );
}

function isPrintJob(value: unknown): value is PrintJob {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (typeof value.order_id === "number" || typeof value.order_id === "string") &&
    isOneOf(value.status, ["Preparing", "Queued", "Printing", "Printed", "Failed", "Cancelled"]) &&
    (typeof value.progress_percent === "number" || value.progress_percent === null) &&
    (typeof value.status_message === "string" || value.status_message === null) &&
    (typeof value.failure_reason === "string" || value.failure_reason === null) &&
    (typeof value.printer_job_id === "string" || value.printer_job_id === null) &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string" &&
    (typeof value.completed_at === "string" || value.completed_at === null) &&
    Array.isArray(value.items) &&
    value.items.every((item) =>
      isRecord(item) &&
      (typeof item.id === "number" || typeof item.id === "string") &&
      (typeof item.document_id === "number" || typeof item.document_id === "string" || item.document_id === null) &&
      typeof item.file_name === "string" &&
      typeof item.mime_type === "string" &&
      (typeof item.size_bytes === "number" || typeof item.size_bytes === "string") &&
      typeof item.requested_copies === "number" &&
      isPrintSettings(item.settings) &&
      isOneOf(item.status, ["Preparing", "Queued", "Printing", "Printed", "Failed", "Cancelled"]) &&
      (typeof item.failure_reason === "string" || item.failure_reason === null)
    )
  );
}

function isPrintJobsResponse(
  value: unknown
): value is { printJobs: PrintJob[]; printer: PrinterConnection } {
  return (
    isRecord(value) &&
    Array.isArray(value.printJobs) &&
    value.printJobs.every(isPrintJob) &&
    isRecord(value.printer) &&
    typeof value.printer.configured === "boolean" &&
    isOneOf(value.printer.state, ["not_configured", "connected", "disconnected", "error"]) &&
    (typeof value.printer.printerName === "string" || value.printer.printerName === null) &&
    typeof value.printer.message === "string"
  );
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
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [orderDetails, setOrderDetails] = useState<OrderDetails | null>(null);
  const [orderDocuments, setOrderDocuments] = useState<OrderDocument[]>([]);
  const [printJobs, setPrintJobs] = useState<PrintJob[]>([]);
  const [printerConnection, setPrinterConnection] = useState<PrinterConnection>({
    configured: false,
    state: "not_configured",
    printerName: null,
    message: "Printer status has not been checked.",
  });
  const [printJobsLoading, setPrintJobsLoading] = useState(false);
  const [printJobsError, setPrintJobsError] = useState("");
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const [printLoading, setPrintLoading] = useState(false);
  const [printProgress, setPrintProgress] = useState("");
  const [printError, setPrintError] = useState("");
  const dashboardRequest = useRef<AbortController | null>(null);
  const detailsRequest = useRef<AbortController | null>(null);
  const printRequest = useRef<AbortController | null>(null);
  const printPreparationInFlight = useRef(false);
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [showRevenue, setShowRevenue] = useState(false);
  const [shopOpen, setShopOpen] = useState(true);
  const [complaint, setComplaint] = useState({ subject: "", description: "" });
  const [changeRequest, setChangeRequest] = useState({ name: "", address: "", image_url: "", reason: "" });

  const loadDashboard = useCallback(async (showRefresh = false) => {
    dashboardRequest.current?.abort();
    const controller = new AbortController();
    dashboardRequest.current = controller;

    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const meResponse = await fetch("/api/shopkeeper/me", { cache: "no-store", signal: controller.signal });

      if (meResponse.status === 401) {
        router.replace("/shopkeeper/login");
        return;
      }

      const meResult = await meResponse.json();

      if (!meResponse.ok || !meResult.shopkeeper) {
        throw new Error(meResult.error || "Could not verify shopkeeper account. Please sign in again.");
      }

      setShopkeeper(meResult.shopkeeper);

      const params = new URLSearchParams({ page: String(page) });
      if (statusFilter) params.set("status", statusFilter);
      if (search.trim()) params.set("search", search.trim());

      const [shopResponse, pricingResponse, ordersResponse] = await Promise.all([
        fetch("/api/shopkeeper/shop", { cache: "no-store", signal: controller.signal }),
        fetch("/api/shopkeeper/pricing", { cache: "no-store", signal: controller.signal }),
        fetch(`/api/shopkeeper/orders?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        }),
      ]);
      const [shopResult, pricingResult, ordersResult] = await Promise.all([
        shopResponse.json(),
        pricingResponse.json(),
        ordersResponse.json(),
      ]);

      if (shopResponse.ok && shopResult.shop) setShopOpen(Boolean(shopResult.shop.is_open));
      if (pricingResponse.ok && pricingResult.pricing) {
        setPricing(pricingResult.pricing);
      }

      if (ordersResponse.status === 401) {
        router.replace("/shopkeeper/login");
        return;
      }

      if (!ordersResponse.ok || !Array.isArray(ordersResult.orders)) {
        throw new Error(ordersResult.error || "Could not load orders.");
      }

      setOrders(ordersResult.orders);
      setTotalPages(Number(ordersResult.pagination?.totalPages || 1));
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Could not load dashboard.");
      }
    } finally {
      if (dashboardRequest.current === controller) {
        setLoading(false);
        setRefreshing(false);
        dashboardRequest.current = null;
      }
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
      void loadDashboard(true);
    }, 250);

    return () => {
      window.clearTimeout(initialLoad);
      dashboardRequest.current?.abort();
    };
  }, [loadDashboard]);

  useEffect(() => {
    return () => {
      detailsRequest.current?.abort();
      printRequest.current?.abort();
    };
  }, []);

  async function handleLogout() {
    try {
      await fetch("/api/shopkeeper/logout", { method: "POST" });
    } finally {
      router.replace("/shopkeeper/login");
      router.refresh();
    }
  }

  async function openOrderDetails(order: Order) {
    detailsRequest.current?.abort();
    printRequest.current?.abort();
    setSelectedOrderId(String(order.id));
    setOrderDetails(null);
    setOrderDocuments([]);
    setPrintJobs([]);
    setPrintJobsError("");
    setPrintJobsLoading(true);
    setPrinterConnection({
      configured: false,
      state: "not_configured",
      printerName: null,
      message: "Checking printer connection...",
    });
    setDetailsError("");
    setDetailsLoading(true);
    setPrintError("");
    setPrintProgress("");

    const controller = new AbortController();
    detailsRequest.current = controller;

    try {
      const response = await fetch(`/api/shopkeeper/orders/${order.id}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401) {
        router.replace("/shopkeeper/login");
        return;
      }

      const result: unknown = await response.json();
      if (!response.ok || !isOrderDetailsResponse(result)) {
        const message = isRecord(result) && typeof result.error === "string"
          ? result.error
          : "Could not load order details.";
        throw new Error(message);
      }

      setOrderDetails(result.order);
      setOrderDocuments(result.documents);

      try {
        const jobsResponse = await fetch(`/api/shopkeeper/orders/${order.id}/print-jobs`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (jobsResponse.status === 401) {
          router.replace("/shopkeeper/login");
          return;
        }
        const jobsResult: unknown = await jobsResponse.json();
        if (!jobsResponse.ok || !isPrintJobsResponse(jobsResult)) {
          const message = isRecord(jobsResult) && typeof jobsResult.error === "string"
            ? jobsResult.error
            : "Could not load print-job information.";
          throw new Error(message);
        }
        setPrintJobs(jobsResult.printJobs);
        setPrinterConnection(jobsResult.printer);
      } catch (err) {
        if (!controller.signal.aborted) {
          setPrintJobsError(err instanceof Error ? err.message : "Could not load print-job information.");
        }
      } finally {
        if (!controller.signal.aborted) setPrintJobsLoading(false);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setDetailsError(err instanceof Error ? err.message : "Could not load order details.");
      }
    } finally {
      if (!controller.signal.aborted) {
        setDetailsLoading(false);
        setPrintJobsLoading(false);
      }
      if (detailsRequest.current === controller) detailsRequest.current = null;
    }
  }

  function closeOrderDetails() {
    detailsRequest.current?.abort();
    printRequest.current?.abort();
    detailsRequest.current = null;
    printRequest.current = null;
    setSelectedOrderId(null);
    setOrderDetails(null);
    setOrderDocuments([]);
    setPrintJobs([]);
    setPrintJobsError("");
    setPrintJobsLoading(false);
    setDetailsLoading(false);
    setDetailsError("");
    setPrintLoading(false);
    setPrintProgress("");
    setPrintError("");
  }

  async function prepareDocumentsForPrinting() {
    if (!orderDetails || printPreparationInFlight.current) return;

    printPreparationInFlight.current = true;
    printRequest.current?.abort();
    setPrintError("");
    setPrintProgress("");
    setPrintLoading(true);

    const controller = new AbortController();
    printRequest.current = controller;

    try {
      const response = await fetch(`/api/shopkeeper/orders/${orderDetails.id}/print-jobs`, {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401) {
        router.replace("/shopkeeper/login");
        throw new Error("Your session expired. Please sign in again.");
      }

      const result: unknown = await response.json();
      const preparedJob = isRecord(result) ? result.job : null;
      if (isPrintJob(preparedJob)) {
        setPrintJobs((current) => [
          preparedJob,
          ...current.filter((job) => job.id !== preparedJob.id),
        ]);
      }
      if (isRecord(result) && isRecord(result.printer)) {
        const printer = result.printer;
        if (
          typeof printer.configured === "boolean" &&
          isOneOf(printer.state, ["not_configured", "connected", "disconnected", "error"]) &&
          (typeof printer.printerName === "string" || printer.printerName === null) &&
          typeof printer.message === "string"
        ) {
          setPrinterConnection({
            configured: printer.configured,
            state: printer.state,
            printerName: printer.printerName,
            message: printer.message,
          });
        }
      }
      if (!response.ok) {
        const message = isRecord(result) && typeof result.error === "string"
          ? result.error
          : "Could not prepare the print job.";
        throw new Error(message);
      }
      if (!isRecord(result) || !isPrintJob(result.job) || typeof result.message !== "string") {
        throw new Error("The print-job response was invalid. Refresh and try again.");
      }
      setPrintProgress(result.message);
    } catch (err) {
      if (!controller.signal.aborted) {
        setPrintError(err instanceof Error ? err.message : "Could not prepare the print job.");
      }
    } finally {
      if (!controller.signal.aborted) setPrintLoading(false);
      if (printRequest.current === controller) printRequest.current = null;
      printPreparationInFlight.current = false;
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
                <p className="mt-1 text-sm text-gray-500">Select an OTP to view its order details.</p>
              </div>
            </div>

            <div className="space-y-3 border-b border-gray-100 bg-gray-50 px-5 py-4 sm:px-6">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3">
                <Search size={16} className="shrink-0 text-gray-400" />
                <input
                  type="search"
                  inputMode="numeric"
                  maxLength={4}
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value.replace(/\D/g, "").slice(0, 4));
                    setPage(1);
                  }}
                  aria-label="Search by four-digit OTP"
                  placeholder="Search OTP..."
                  className="h-10 w-full bg-transparent text-sm outline-none"
                />
              </label>
              <div role="group" aria-label="Filter orders by status" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {([
                  ["", "All Orders"],
                  ["Pending", "Pending"],
                  ["Completed", "Completed"],
                  ["Expired", "Expired"],
                ] as const).map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={statusFilter === value}
                    onClick={() => {
                      setStatusFilter(value);
                      setPage(1);
                    }}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                      statusFilter === value
                        ? "bg-[#142B4A] text-white"
                        : "border border-gray-200 bg-white text-gray-600 hover:border-orange-200 hover:text-orange-700"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {orders.length === 0 ? (
              <div className="px-5 py-16 text-center">
                <FileText size={34} className="mx-auto text-gray-300" />
                <h4 className="mt-4 font-semibold text-gray-800">No orders found</h4>
                <p className="mt-1 text-sm text-gray-500">Try another OTP or status filter.</p>
              </div>
            ) : (
              <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
                {orders.map((order) => {
                  const selected = selectedOrderId === String(order.id);
                  return (
                    <button
                      key={String(order.id)}
                      type="button"
                      aria-pressed={selected}
                      aria-label={`OTP ${order.otp}, ${order.status}`}
                      onClick={() => void openOrderDetails(order)}
                      className={`min-h-36 rounded-2xl border p-5 text-left transition duration-150 hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                        selected
                          ? "border-[#f28c28] bg-orange-50/50 ring-1 ring-orange-200"
                          : "border-gray-200 bg-white hover:border-orange-200"
                      }`}
                    >
                      <span className="block text-4xl font-extrabold tracking-[0.16em] text-[#142B4A]">
                        {order.otp}
                      </span>
                      <span className={`mt-4 inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusClass(order.status)}`}>
                        {order.status}
                      </span>
                    </button>
                  );
                })}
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

      {selectedOrderId && (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="Close order details"
            onClick={closeOrderDetails}
            className="absolute inset-0 h-full w-full cursor-default bg-gray-900/40"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-details-title"
            className="relative ml-auto flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-gray-100 px-5 py-4 sm:px-7">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">Order details</p>
                <h2 id="order-details-title" className="mt-1 text-xl font-bold text-[#142B4A]">
                  {orderDetails ? `OTP ${orderDetails.otp}` : "Print order"}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeOrderDetails}
                aria-label="Close order details"
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
              >
                <X size={20} />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
              {detailsLoading && (
                <p role="status" className="py-12 text-center text-sm text-gray-500">
                  Loading order details...
                </p>
              )}
              {detailsError && (
                <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
                  {detailsError}
                </div>
              )}

              {orderDetails && (
                <div className="space-y-7">
                  <section>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-4xl font-extrabold tracking-[0.16em] text-[#142B4A]">
                          {orderDetails.otp}
                        </p>
                        <p className="mt-1 text-sm text-gray-500">Order PM-{orderDetails.id}</p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(orderDetails.status)}`}>
                        {orderDetails.status}
                      </span>
                    </div>

                    <h3 className="mt-6 text-sm font-bold text-gray-900">Order information</h3>
                    <dl className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-gray-100 bg-gray-50 p-4 sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-gray-500">Student</dt>
                        <dd className="mt-1 text-sm font-medium text-gray-800">{orderDetails.student_name || "Not available"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-gray-500">Order date</dt>
                        <dd className="mt-1 text-sm font-medium text-gray-800">{formatUtcDateTime(orderDetails.created_at)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-gray-500">Total amount</dt>
                        <dd className="mt-1 text-sm font-medium text-gray-800">{formatMoney(orderDetails.total_amount)}</dd>
                      </div>
                      {orderDetails.completed_at && (
                        <div>
                          <dt className="text-xs text-gray-500">Completed at</dt>
                          <dd className="mt-1 text-sm font-medium text-gray-800">{formatUtcDateTime(orderDetails.completed_at)}</dd>
                        </div>
                      )}
                      {orderDetails.rejection_reason && (
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-gray-500">Rejection reason</dt>
                          <dd className="mt-1 text-sm font-medium text-gray-800">{orderDetails.rejection_reason}</dd>
                        </div>
                      )}
                    </dl>
                  </section>

                  <section>
                    <h3 className="text-sm font-bold text-gray-900">Document information</h3>
                    {orderDocuments.length === 0 ? (
                      <p className="mt-3 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">
                        No uploaded documents are attached to this order.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {orderDocuments.map((document) => (
                          <article key={String(document.id)} className="rounded-xl border border-gray-200 p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h4 className="break-all text-sm font-semibold text-gray-900">{document.file_name}</h4>
                                <p className="mt-1 break-all text-xs text-gray-500">{document.mime_type}</p>
                              </div>
                              <FileText size={18} className="mt-0.5 shrink-0 text-orange-500" />
                            </div>
                            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
                              {([
                                ["Pages", String(document.pages)],
                                ["Copies", String(document.settings.copies)],
                                ["Colour", document.settings.color],
                                ["Paper size", document.settings.paperSize],
                                ["Sides", document.settings.sides],
                                ["Orientation", document.settings.orientation],
                                ["Print quality", document.settings.quality],
                                ["Binding", document.settings.binding],
                                [
                                  "Page range",
                                  document.settings.pageRange === "Custom pages"
                                    ? document.settings.customPageRange
                                    : "All pages",
                                ],
                              ] as const).map(([label, value]) => (
                                <div key={label}>
                                  <dt className="text-gray-500">{label}</dt>
                                  <dd className="mt-1 font-medium text-gray-800">{value || "Not specified"}</dd>
                                </div>
                              ))}
                            </dl>
                          </article>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-gray-900">Print-job summary</h3>
                      {printJobs[0] && (
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${printJobStatusClass(printJobs[0].status)}`}>
                          {printJobs[0].status}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                      <div><p className="text-gray-500">Documents</p><p className="mt-1 font-semibold text-gray-800">{printJobs[0]?.items.length ?? orderDocuments.length}</p></div>
                      <div><p className="text-gray-500">Total copies</p><p className="mt-1 font-semibold text-gray-800">{printJobs[0] ? printJobs[0].items.reduce((total, item) => total + item.requested_copies, 0) : orderDocuments.reduce((total, document) => total + document.settings.copies, 0)}</p></div>
                    </div>
                    {printJobsLoading && <p role="status" className="mt-3 text-xs text-gray-500">Loading print-job history...</p>}
                    {printJobsError && <p role="alert" className="mt-3 text-xs text-red-700">{printJobsError}</p>}
                    {printJobs[0] ? (
                      <div className="mt-3 space-y-2 border-t border-gray-200 pt-3">
                        <p className="break-all text-xs text-gray-500">Job {printJobs[0].id} · {formatUtcDateTime(printJobs[0].created_at)}</p>
                        {printJobs[0].status_message && <p className="text-xs text-gray-600">{printJobs[0].status_message}</p>}
                        {printJobs[0].failure_reason && <p role="alert" className="text-xs text-red-700">{printJobs[0].failure_reason}</p>}
                        {printJobs[0].status === "Printing" && printJobs[0].progress_percent !== null && (
                          <div>
                            <div className="flex justify-between text-xs text-gray-500"><span>Printer progress</span><span>{printJobs[0].progress_percent}%</span></div>
                            <progress max={100} value={printJobs[0].progress_percent} aria-label="Printer job progress" className="mt-1 h-1.5 w-full accent-orange-500" />
                          </div>
                        )}
                        {printJobs[0].items.map((item) => (
                          <div key={String(item.id)} className="rounded-lg bg-white px-3 py-2">
                            <p className="break-all text-xs font-semibold text-gray-800">{item.file_name}</p>
                            <p className="mt-1 text-xs leading-5 text-gray-500">{describePrintSettings(item.settings)}</p>
                          </div>
                        ))}
                      </div>
                    ) : !printJobsLoading && (
                      <p className="mt-3 text-xs text-gray-500">No print job has been prepared for this order yet.</p>
                    )}
                    <div className="mt-3 flex items-start gap-2 border-t border-gray-200 pt-3">
                      <Printer size={15} className="mt-0.5 shrink-0 text-gray-500" />
                      <div>
                        <p className="text-xs font-semibold text-gray-700">
                          Printer: {printerConnection.state === "connected"
                            ? printerConnection.printerName || "Connected"
                            : printerConnection.state === "disconnected"
                              ? "Disconnected"
                              : printerConnection.state === "error"
                                ? "Status unavailable"
                                : "Not configured"}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-gray-500">
                          {printerConnection.message} Automatic printing is disabled until a printer integration is available. Prepared jobs remain queued and are not confirmed printed.
                        </p>
                      </div>
                    </div>
                  </section>
                </div>
              )}
            </div>

            {orderDetails && (
              <footer className="max-h-[45vh] shrink-0 space-y-3 overflow-y-auto border-t border-gray-100 bg-white px-5 py-4 sm:px-7">
                <button
                  type="button"
                  onClick={() => void prepareDocumentsForPrinting()}
                  disabled={
                    printLoading ||
                    detailsLoading ||
                    orderDocuments.length === 0 ||
                    orderDetails.status !== "Pending" ||
                    printJobs.some((job) => ["Preparing", "Queued", "Printing"].includes(job.status))
                  }
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#f28c28] px-4 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Printer size={17} />
                  {printLoading
                    ? "Preparing print job..."
                    : printJobs.some((job) => ["Preparing", "Queued", "Printing"].includes(job.status))
                      ? "Print job queued"
                      : "Print Documents"}
                </button>

                {printProgress && (
                  <p role="status" aria-live="polite" className="text-sm text-gray-600">
                    {printProgress}
                  </p>
                )}
                {printError && (
                  <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                    {printError}
                  </p>
                )}

                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeOrderDetails}
                    className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                </div>
              </footer>
            )}
          </aside>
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