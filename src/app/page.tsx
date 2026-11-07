
"use client";

import Image from "next/image";
import { signIn, signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  UploadCloud,
  FileText,
  X,
  CheckCircle2,
  Clock3,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  FileImage,
  ArrowUpRight,
  Printer,
  KeyRound,
  Bell,
  RefreshCw,
} from "lucide-react";

type PrintOrder = {
  id: string;
  document: string;
  shop: string;
  date: string;
  pages: number;
  copies: number;
  otp: string;
  amount: number;
  status: "Pending" | "Completed" | "Rejected" | "Expired";
  expiresAt?: string;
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

type UploadedDocument = {
  file: File;
  pages: number;
  dimensions: string;
  settings: PrintSettings;
  storageId: string;
  previewUrl: string;
};

type Shop = {
  id: string;
  name: string;
  address: string | null;
  imageUrl: string | null;
  isOpen: boolean;
  prices: {
    blackWhite: number;
    colour: number;
    premiumFee: number;
    spiralBindingFee: number;
    staplingFee: number;
    a3Multiplier: number;
    doubleSidedMultiplier: number;
  } | null;
};

type ApiOrder = {
  id: number | string;
  document: string | null;
  shop: string;
  created_at: string;
  pages?: number | string;
  copies?: number | string;
  otp: string | null;
  amount: number | string;
  status: PrintOrder["status"];
  expires_at: string;
};

type UserNotification = {
  id: number | string;
  order_id: number | string | null;
  type: string;
  title: string;
  message: string;
  read_at: string | null;
  created_at: string;
};

const defaultPrintSettings: PrintSettings = {
  color: "Black & White",
  sides: "Single",
  paperSize: "A4",
  orientation: "Portrait",
  copies: 1,
  pageRange: "All pages",
  customPageRange: "",
  quality: "Standard",
  binding: "None",
};

const walkthroughSteps = [
  {
    number: "01",
    title: "Upload your document",
    description:
      "Choose a PDF, JPG or PNG from your device. You can upload multiple files at once.",
    icon: UploadCloud,
  },
  {
    number: "02",
    title: "Choose your shop",
    description:
      "Pick a printing shop and select the print settings that work for you.",
    icon: Printer,
  },
  {
    number: "03",
    title: "Share your OTP",
    description:
      "Get your collection OTP and show it to the shop when your prints are ready.",
    icon: KeyRound,
  },
];

export default function StudentDashboard() {
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const documentsRef = useRef<UploadedDocument[]>([]);

  const { data: session, status: authStatus } = useSession();

  const user = session?.user
    ? {
        name: session.user.name || "PrintMitra User",
        email: session.user.email || "",
      }
    : null;

  const [documents, setDocuments] = useState<UploadedDocument[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [isLoadingShops, setIsLoadingShops] = useState(false);
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [dragging, setDragging] = useState(false);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const [error, setError] = useState("");
  const [walkthroughStep, setWalkthroughStep] = useState(0);
  const [walkthroughOpen, setWalkthroughOpen] = useState(true);
  const [walkthroughReady, setWalkthroughReady] = useState(false);
  const [expandedDocumentIndex, setExpandedDocumentIndex] = useState<number | null>(0);
  const [ordersRefreshToken, setOrdersRefreshToken] = useState(0);
  const [checkoutStage, setCheckoutStage] = useState<
    "editing" | "summary" | "shop" | "otp" | "dashboard"
  >("editing");
  const [selectedShop, setSelectedShop] = useState("");
  const [createdOtp, setCreatedOtp] = useState("");
  const [createdOrderId, setCreatedOrderId] = useState("");
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [complaintOpen, setComplaintOpen] = useState(false);
  const [studentComplaint, setStudentComplaint] = useState({ subject: "", description: "", order_id: "" });
  const [detailOrder, setDetailOrder] = useState<{ order: Record<string, unknown>; documents: Array<Record<string, unknown>> } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Scroll reveal animation
  useEffect(() => {
    const elements = document.querySelectorAll(".reveal");

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    elements.forEach((element) => observer.observe(element));

    return () => observer.disconnect();
  }, []);

  // Load only the signed-in user's orders.
  useEffect(() => {
    if (authStatus === "loading") return;

    if (authStatus !== "authenticated") {
      queueMicrotask(() => {
        setOrders([]);
        setIsLoadingOrders(false);
      });
      return;
    }

    let cancelled = false;

    const loadOrders = async () => {
      setIsLoadingOrders(true);

      try {
        const response = await fetch("/api/me/orders", {
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok || !Array.isArray(result)) {
          throw new Error(
            result?.error || "Could not load your recent orders."
          );
        }

        if (cancelled) return;

        const mappedOrders: PrintOrder[] = (
          result as ApiOrder[]
        ).map((order) => ({
          id: `PM-${order.id}`,
          document: order.document || "Print order",
          shop: order.shop,
          date: new Date(order.created_at).toLocaleString(),
          pages: Number(order.pages || 0),
          copies: Number(order.copies || 0),
          otp: order.otp || "",
          amount: Number(order.amount || 0),
          status: order.status,
          expiresAt: order.expires_at,
        }));

        setOrders(mappedOrders);
      } catch (requestError) {
        if (!cancelled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Could not load your recent orders."
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingOrders(false);
        }
      }
    };

    void loadOrders();

    return () => {
      cancelled = true;
    };
  }, [authStatus, ordersRefreshToken]);

  const loadNotifications = useCallback(async () => {
    if (authStatus !== "authenticated") {
      setNotifications([]);
      setUnreadNotifications(0);
      return;
    }

    try {
      const response = await fetch("/api/me/notifications", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Could not load notifications.");
      setNotifications(Array.isArray(result.notifications) ? result.notifications : []);
      setUnreadNotifications(Number(result.unreadCount || 0));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not load notifications."
      );
    }
  }, [authStatus]);

  useEffect(() => {
    if (authStatus !== "authenticated") return;
    const timer = window.setTimeout(() => void loadNotifications(), 0);
    const interval = window.setInterval(() => void loadNotifications(), 30_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [authStatus, loadNotifications]);

  const markNotificationRead = async (id: number | string) => {
    try {
      const response = await fetch("/api/me/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error("Could not update notification.");
      setNotifications((current) =>
        current.map((notification) =>
          String(notification.id) === String(id)
            ? { ...notification, read_at: new Date().toISOString() }
            : notification
        )
      );
      setUnreadNotifications((count) => Math.max(0, count - 1));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update notification."
      );
    }
  };

  const markAllNotificationsRead = async () => {
    try {
      const response = await fetch("/api/me/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (!response.ok) throw new Error("Could not update notifications.");
      setNotifications((current) =>
        current.map((notification) => ({
          ...notification,
          read_at: notification.read_at || new Date().toISOString(),
        }))
      );
      setUnreadNotifications(0);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update notifications."
      );
    }
  };

  const submitStudentComplaint = async () => {
    try {
      const response = await fetch("/api/support/complaints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: studentComplaint.subject,
          description: studentComplaint.description,
          order_id: studentComplaint.order_id || undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not submit complaint.");
      setStudentComplaint({ subject: "", description: "", order_id: "" });
      setComplaintOpen(false);
      setError("Your complaint was sent to PrintMitra support.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not submit complaint.");
    }
  };

  const viewOrderDetails = async (orderId: string) => {
    setDetailLoading(true);
    try {
      const response = await fetch(`/api/me/orders/${orderId.replace("PM-", "")}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load order details.");
      setDetailOrder(result);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load order details.");
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const loadShops = async () => {
      setIsLoadingShops(true);

      try {
        const response = await fetch("/api/shops", { cache: "no-store" });
        const result = await response.json();

        if (!response.ok || !result?.data?.shops) {
          throw new Error(
            result?.error?.message || "Could not load printing shops."
          );
        }

        if (!cancelled) {
          setShops(result.data.shops as Shop[]);
        }
      } catch (requestError) {
        if (!cancelled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Could not load printing shops."
          );
        }
      } finally {
        if (!cancelled) setIsLoadingShops(false);
      }
    };

    void loadShops();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  useEffect(() => {
    return () => {
      documentsRef.current.forEach((document) =>
        URL.revokeObjectURL(document.previewUrl)
      );
    };
  }, []);

  // Walkthrough entrance animation
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setWalkthroughReady(true);
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  const handleGoogleLogin = async () => {
    setError("");

    try {
      await signIn("google", {
        redirectTo: "/",
      });
    } catch {
      setError("Google sign-in could not be started. Please try again.");
    }
  };

  const handleUploadAccess = () => {
    if (authStatus !== "authenticated") {
      setShowLoginPrompt(true);
      return;
    }

    fileInputRef.current?.click();
  };

  const handleLogout = async () => {
    try {
      await signOut({
        redirectTo: "/",
      });
    } catch {
      setError("Could not sign out. Please try again.");
    }
  };

  // Inspect uploaded files.
  const inspectFile = async (file: File): Promise<UploadedDocument> => {
    if (file.type === "application/pdf") {
      const contents = await file.arrayBuffer();
      const text = new TextDecoder("latin1").decode(contents);

      const pages = Math.max(
        1,
        (text.match(/\/Type\s*\/Page\b/g) || []).length
      );

      const mediaBox = text.match(
        /\/MediaBox\s*\[\s*0\s*0\s*([\d.]+)\s+([\d.]+)/
      );

      const dimensions = mediaBox
        ? `${Math.round(Number(mediaBox[1]) * 0.3528)} × ${Math.round(
            Number(mediaBox[2]) * 0.3528
          )} mm`
        : "PDF page size";

      return {
        file,
        pages,
        dimensions,
        settings: { ...defaultPrintSettings },
        storageId: "",
        previewUrl: URL.createObjectURL(file),
      };
    }

    const dimensions = await new Promise<string>((resolve) => {
      const image = new window.Image();
      const objectUrl = URL.createObjectURL(file);

      image.onload = () => {
        resolve(`${image.naturalWidth} × ${image.naturalHeight} px`);
        URL.revokeObjectURL(objectUrl);
      };

      image.onerror = () => {
        resolve("Image dimensions unavailable");
        URL.revokeObjectURL(objectUrl);
      };

      image.src = objectUrl;
    });

    return {
      file,
      pages: 1,
      dimensions,
      settings: { ...defaultPrintSettings },
      storageId: "",
      previewUrl: URL.createObjectURL(file),
    };
  };

  // File validation and selection.
  const handleFiles = async (selectedFiles: FileList | File[]) => {
    setError("");

    const validFiles: File[] = [];
    const invalidFiles: string[] = [];

    Array.from(selectedFiles).forEach((file) => {
      if (
        !["application/pdf", "image/jpeg", "image/png"].includes(
          file.type
        )
      ) {
        invalidFiles.push(`${file.name}: Unsupported file format`);
      } else if (file.size > 15 * 1024 * 1024) {
        invalidFiles.push(`${file.name}: File exceeds 15 MB`);
      } else {
        validFiles.push(file);
      }
    });

    if (invalidFiles.length > 0) {
      setError(invalidFiles.join(". "));
    }

    if (validFiles.length > 0) {
      try {
        const inspectedFiles = await Promise.all(
          validFiles.map(inspectFile)
        );
        const formData = new FormData();
        validFiles.forEach((file) => formData.append("files", file));

        const uploadResponse = await fetch("/api/documents/upload", {
          method: "POST",
          body: formData,
        });
        const uploadResult = await uploadResponse.json();

        if (!uploadResponse.ok || !uploadResult?.data?.documents) {
          throw new Error(
            uploadResult?.error?.message || "Could not upload documents."
          );
        }

        const uploadedMetadata = uploadResult.data.documents as Array<{
          id: string;
        }>;

        setDocuments((previous) => {
          const next = [
            ...previous,
            ...inspectedFiles.map((document, index) => ({
              ...document,
              storageId: uploadedMetadata[index]?.id || "",
            })),
          ];

          setExpandedDocumentIndex(
            next.length > 0 ? next.length - 1 : null
          );

          return next;
        });
      } catch {
        setError("Could not inspect one or more selected files.");
      }
    }
  };

  const removeFile = (index: number) => {
    setDocuments((previous) => {
      const removed = previous[index];
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return previous.filter((_, i) => i !== index);
    });

    setExpandedDocumentIndex((previous) => {
      if (previous === null || previous === index) return null;
      return previous > index ? previous - 1 : previous;
    });
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);

    if (authStatus !== "authenticated") {
      void handleGoogleLogin();
      return;
    }

    void handleFiles(event.dataTransfer.files);
  };

  const formatSize = (bytes: number) => {
    return bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(0)} KB`
      : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const updateDocumentSettings = (
    index: number,
    settings: Partial<PrintSettings>
  ) => {
    setDocuments((previous) =>
      previous.map((item, documentIndex) => {
        if (documentIndex === index) {
          return {
            ...item,
            settings: { ...item.settings, ...settings },
          };
        }

        return item;
      })
    );
  };

  const applySettingsToAll = (index: number) => {
    const source = documents[index];
    if (!source) return;
    setDocuments((previous) =>
      previous.map((item) => ({
        ...item,
        settings: { ...source.settings },
      }))
    );
  };

  const getSelectedPageCount = (settings: PrintSettings, totalPages: number) => {
    if (settings.pageRange === "All pages") return totalPages;
    const selected = new Set<number>();
    for (const part of settings.customPageRange.split(",")) {
      const segment = part.trim();
      const range = segment.match(/^(\d+)\s*-\s*(\d+)$/);
      const single = segment.match(/^(\d+)$/);
      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        if (start < 1 || end < start || end > totalPages) return 0;
        for (let page = start; page <= end; page += 1) selected.add(page);
      } else if (single) {
        const page = Number(single[1]);
        if (page < 1 || page > totalPages) return 0;
        selected.add(page);
      } else {
        return 0;
      }
    }
    return selected.size;
  };

  // Client-side price estimate.
  const getDocumentPrice = (item: UploadedDocument) => {
    const settings = item.settings;
    const selectedShopData = shops.find(
      (shop) => shop.name === selectedShop
    );
    const prices = selectedShopData?.prices;
    const baseRate =
      settings.color === "Colour"
        ? prices?.colour ?? 8
        : prices?.blackWhite ?? 3;
    const sideMultiplier =
      settings.sides === "Double-sided"
        ? prices?.doubleSidedMultiplier ?? 0.8
        : 1;
    const qualityFee =
      settings.quality === "Premium" ? prices?.premiumFee ?? 5 : 0;
    const bindingFee =
      settings.binding === "None"
        ? 0
        : settings.binding === "Spiral"
          ? prices?.spiralBindingFee ?? 35
          : prices?.staplingFee ?? 20;
    const paperMultiplier =
      settings.paperSize === "A3" ? prices?.a3Multiplier ?? 1.5 : 1;

    const selectedPages = getSelectedPageCount(settings, item.pages);
    return Math.round(
      (selectedPages *
        settings.copies *
        baseRate *
        sideMultiplier *
        paperMultiplier +
        qualityFee +
        bindingFee) * 100
    ) / 100;
  };

  const totalAmount = documents.reduce(
    (total, item) => total + getDocumentPrice(item),
    0
  );

  // Save order. The server generates and returns the OTP.
  const saveOrderAndLoadDashboard = async () => {
    if (authStatus !== "authenticated" || !user) {
      setError("Please sign in with Google before placing an order.");
      return;
    }

    if (!documents.length || !selectedShop) {
      setError("Please add documents and select a printing shop.");
      return;
    }

    const hasInvalidRange = documents.some(
      (item) => getSelectedPageCount(item.settings, item.pages) === 0
    );
    if (hasInvalidRange) {
      setError("Please enter a valid custom page range for every document.");
      return;
    }

    setIsSavingOrder(true);
    setError("");

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          shop: selectedShop,
          totalAmount,
          documents: documents.map((item) => ({
            fileName: item.file.name,
            mimeType: item.file.type,
            sizeBytes: item.file.size,
            pages: item.pages,
            dimensions: item.dimensions,
            storageId: item.storageId,
            price: getDocumentPrice(item),
            settings: item.settings,
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Could not save your order."
        );
      }

      if (!result.otp || !result.orderId) {
        throw new Error(
          "The order was created, but its confirmation details were missing. Refresh your order history."
        );
      }

      const orderId = String(result.orderId);
      const serverOtp = String(result.otp);

      setCreatedOtp(serverOtp);
      setCreatedOrderId(`PM-${orderId}`);

      const newOrder: PrintOrder = {
        id: `PM-${orderId}`,
        document: documents
          .map((item) => item.file.name)
          .join(", "),
        shop: selectedShop,
        date: new Date().toLocaleString(),
        pages: documents.reduce(
          (total, item) => total + item.pages,
          0
        ),
        copies: documents.reduce(
          (total, item) => total + item.settings.copies,
          0
        ),
        otp: serverOtp,
        amount: Number(result.totalAmount),
        status: "Pending",
        expiresAt: result.expiresAt || undefined,
      };

      setOrders((previous) => [newOrder, ...previous]);
      setShowAllOrders(true);
      setCheckoutStage("otp");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not save your order."
      );
    } finally {
      setIsSavingOrder(false);
    }
  };

  const ordersToShow = showAllOrders
    ? orders
    : orders.slice(0, 3);

  const currentWalkthroughStep = walkthroughSteps[walkthroughStep];

  const isLastWalkthroughStep =
    walkthroughStep === walkthroughSteps.length - 1;

  const goToUpload = () => {
    document.getElementById("upload")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const goToOrders = () => {
    setCheckoutStage("dashboard");

    window.setTimeout(() => {
      document.getElementById("orders")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
  };

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#EEF4F1] text-[#142B4A]">
      <style jsx global>{`
        .reveal {
          opacity: 0;
          transform: translateY(28px);
          transition:
            opacity 700ms ease,
            transform 700ms cubic-bezier(0.2, 0.7, 0.2, 1);
        }

        .reveal.is-visible {
          opacity: 1;
          transform: translateY(0);
        }

        .reveal-delay-1 {
          transition-delay: 120ms;
        }

        .reveal-delay-2 {
          transition-delay: 220ms;
        }

        .reveal-delay-3 {
          transition-delay: 320ms;
        }

        @media (prefers-reduced-motion: reduce) {
          .reveal,
          .reveal.is-visible {
            opacity: 1;
            transform: none;
            transition: none;
          }

          .walkthrough-backdrop,
          .walkthrough-card {
            opacity: 1 !important;
            transform: none !important;
            transition: none !important;
          }
        }
      `}</style>

      {/* WALKTHROUGH */}
      {authStatus === "unauthenticated" &&
        walkthroughOpen &&
        currentWalkthroughStep && (
        <div
          className={`fixed inset-0 z-[60] flex items-center justify-center px-4 py-6 transition-opacity duration-500 ease-out sm:px-6 ${
            walkthroughReady ? "opacity-100" : "opacity-0"
          }`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="walkthrough-title"
        >
          <div className="walkthrough-backdrop pointer-events-none absolute inset-0 bg-[#142B4A]/45" />

          <div
            className={`walkthrough-card relative w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl transition-all duration-500 ease-out ${
              walkthroughReady
                ? "translate-y-0 scale-100 opacity-100"
                : "translate-y-5 scale-[0.97] opacity-0"
            }`}
          >
            <div className="bg-[#142B4A] px-5 py-5 text-white sm:px-8 sm:py-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-300">
                    Quick walkthrough
                  </p>
                  <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                    Print in 3 simple steps
                  </h2>
                </div>

                <button
                  type="button"
                  aria-label="Skip walkthrough"
                  onClick={() => setWalkthroughOpen(false)}
                  className="rounded-full p-2 text-white/70 transition hover:bg-white/10 hover:text-white"
                >
                  <X size={20} />
                </button>
              </div>

              <div
                className="mt-6 flex gap-2"
                aria-label="Walkthrough progress"
              >
                {walkthroughSteps.map((step, index) => (
                  <span
                    key={step.number}
                    className={`h-1.5 flex-1 rounded-full ${
                      index <= walkthroughStep
                        ? "bg-[#F28C28]"
                        : "bg-white/20"
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="px-5 py-7 sm:px-8 sm:py-9">
              <div className="flex flex-col items-center text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-orange-50 text-[#F28C28]">
                  <currentWalkthroughStep.icon
                    size={38}
                    strokeWidth={1.8}
                  />
                </div>

                <span className="mt-5 text-sm font-bold text-[#F28C28]">
                  Step {currentWalkthroughStep.number}
                </span>

                <h3
                  id="walkthrough-title"
                  className="mt-2 text-2xl font-bold"
                >
                  {currentWalkthroughStep.title}
                </h3>

                <p className="mt-3 max-w-md text-sm leading-6 text-gray-500 sm:text-base">
                  {currentWalkthroughStep.description}
                </p>
              </div>

              <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() =>
                    walkthroughStep === 0
                      ? setWalkthroughOpen(false)
                      : setWalkthroughStep((step) => step - 1)
                  }
                  className="rounded-xl px-4 py-3 text-sm font-semibold text-gray-500 transition hover:bg-gray-50 hover:text-[#142B4A]"
                >
                  {walkthroughStep === 0 ? "Skip" : "Back"}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    isLastWalkthroughStep
                      ? setWalkthroughOpen(false)
                      : setWalkthroughStep((step) => step + 1)
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F28C28] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-orange-100 transition hover:bg-orange-600"
                >
                  {isLastWalkthroughStep
                    ? "Start printing"
                    : "Next step"}
                  {!isLastWalkthroughStep && (
                    <ChevronRight size={18} />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showLoginPrompt && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#142B4A]/45 px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-login-title"
            className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl sm:p-8"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-2xl">
              🔐
            </div>
            <h2 id="upload-login-title" className="mt-5 text-2xl font-bold text-[#142B4A]">
              Login before uploading
            </h2>
            <p className="mt-3 text-sm leading-6 text-gray-500">
              Please log in to upload documents and keep your print orders linked
              to your account.
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <Link
                href="/login"
                onClick={() => setShowLoginPrompt(false)}
                className="rounded-xl bg-[#F28C28] px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-600"
              >
                Go to login
              </Link>
              <button
                type="button"
                onClick={() => setShowLoginPrompt(false)}
                className="rounded-xl px-5 py-3 text-sm font-semibold text-gray-500 transition hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CHECKOUT MODAL */}
      {checkoutStage !== "editing" &&
        checkoutStage !== "dashboard" && (
          <div className="fixed inset-0 z-[55] flex items-center justify-center bg-[#142B4A]/45 px-4 py-6 sm:px-6">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-8">
              {checkoutStage === "summary" && (
                <>
                  <p className="text-sm font-semibold uppercase tracking-wider text-[#F28C28]">
                    Step 1
                  </p>

                  <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                    Review your documents
                  </h2>

                  <div className="mt-6 space-y-3">
                    {documents.map((item, index) => (
                      <div
                        key={`${item.file.name}-${index}`}
                        className="flex items-center justify-between gap-4 rounded-xl bg-[#EEF4F1] p-4"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold">
                            {item.file.name}
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            {item.pages} pages · {item.settings.color} ·{" "}
                            {item.settings.paperSize} ·{" "}
                            {item.settings.copies}{" "}
                            {item.settings.copies === 1
                              ? "copy"
                              : "copies"}
                          </p>
                        </div>

                        <p className="shrink-0 font-bold text-[#142B4A]">
                          ₹{getDocumentPrice(item).toFixed(2)}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-gray-100 pt-4 font-bold">
                    <span>Total MRP</span>
                    <span className="text-lg text-[#F28C28]">
                      ₹{totalAmount.toFixed(2)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCheckoutStage("shop")}
                    className="mt-6 w-full rounded-xl bg-[#142B4A] px-5 py-3.5 text-sm font-semibold text-white hover:bg-[#1d3d66]"
                  >
                    Select a printing shop
                  </button>

                  <button
                    type="button"
                    onClick={() => setCheckoutStage("editing")}
                    className="mt-3 w-full rounded-xl px-5 py-3 text-sm font-semibold text-gray-500 hover:bg-gray-50"
                  >
                    Back to documents
                  </button>
                </>
              )}

              {checkoutStage === "shop" && (
                <>
                  <p className="text-sm font-semibold uppercase tracking-wider text-[#F28C28]">
                    Step 2
                  </p>

                  <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                    Select a printing shop
                  </h2>

                  <p className="mt-2 text-sm text-gray-500">
                    Choose where you want to collect your printed documents.
                  </p>

                  <div className="mt-6 space-y-3">
                    {isLoadingShops ? (
                      <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">
                        Loading active printing shops...
                      </p>
                    ) : shops.length === 0 ? (
                      <p className="rounded-xl border border-orange-100 bg-orange-50 p-4 text-sm text-orange-800">
                        No active printing shops are available right now.
                      </p>
                    ) : shops.filter((shop) => shop.isOpen).map((shop) => (
                      <button
                        key={shop.name}
                        type="button"
                        onClick={() => setSelectedShop(shop.name)}
                        className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${
                          selectedShop === shop.name
                            ? "border-[#F28C28] bg-orange-50"
                            : "border-gray-100 hover:border-orange-200"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          {shop.imageUrl ? (
                            <img src={shop.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                          ) : (
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-lg">🏪</span>
                          )}
                          <span>
                          <span className="block font-semibold">
                            {shop.name}
                          </span>
                          <span className="text-xs text-gray-500">
                            {shop.address || "Address unavailable"}
                          </span>
                          {shop.prices && (
                            <span className="mt-1 block text-[11px] text-gray-400">
                              B&amp;W ₹{shop.prices.blackWhite} · Colour ₹
                              {shop.prices.colour}
                            </span>
                          )}
                          </span>
                        </span>

                        {selectedShop === shop.name && (
                          <CheckCircle2
                            className="text-green-600"
                            size={20}
                          />
                        )}
                      </button>
                    ))}
                  </div>

                  {authStatus !== "authenticated" && (
                    <div className="mt-5 rounded-xl border border-orange-100 bg-orange-50 p-4 text-sm text-orange-800">
                      Sign in with Google before placing your order. Your order history is linked to your account.
                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        className="mt-3 block font-bold underline"
                      >
                        Continue with Google
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={
                      !selectedShop ||
                      isSavingOrder ||
                      authStatus !== "authenticated"
                    }
                    onClick={saveOrderAndLoadDashboard}
                    className="mt-6 w-full rounded-xl bg-[#142B4A] px-5 py-3.5 text-sm font-semibold text-white hover:bg-[#1d3d66] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isSavingOrder
                      ? "Creating your order..."
                      : "Place order"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setCheckoutStage("summary")}
                    className="mt-3 w-full rounded-xl px-5 py-3 text-sm font-semibold text-gray-500 hover:bg-gray-50"
                  >
                    Back to summary
                  </button>
                </>
              )}

              {checkoutStage === "otp" && (
                <>
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-green-50 text-green-600">
                    <CheckCircle2 size={34} />
                  </div>

                  <p className="mt-5 text-center text-sm font-semibold uppercase tracking-wider text-[#F28C28]">
                    Order successfully placed
                  </p>

                  <h2 className="mt-2 text-center text-2xl font-bold sm:text-3xl">
                    Your collection OTP
                  </h2>

                  <p className="mt-2 text-center text-sm text-gray-500">
                    Show this OTP at {selectedShop} when collecting your prints.
                  </p>

                  <p className="mt-3 text-center text-xs text-gray-400">
                    Order ID: {createdOrderId}
                  </p>

                  <div className="my-8 flex justify-center gap-2 sm:gap-3">
                    {createdOtp.split("").map((digit, index) => (
                      <span
                        key={index}
                        className="flex h-14 w-12 items-center justify-center rounded-xl bg-[#142B4A] text-xl font-bold text-white sm:h-16 sm:w-14"
                      >
                        {digit}
                      </span>
                    ))}
                  </div>

                  <div className="rounded-xl bg-orange-50 p-4 text-center text-xs leading-5 text-orange-800">
                    Keep this OTP private and share it only with the printing shop when collecting your order.
                  </div>

                  <button
                    type="button"
                    onClick={goToOrders}
                    className="mt-6 w-full rounded-xl bg-[#F28C28] px-5 py-3.5 text-sm font-semibold text-white hover:bg-orange-600"
                  >
                    View my orders
                  </button>
                </>
              )}
            </div>
          </div>
        )}

      {/* NAVBAR */}
      <header className="sticky top-0 z-50 border-b border-gray-100 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[65px] max-w-[1450px] items-center justify-between px-4 sm:px-8 lg:px-12">
          <Link href="/student" className="flex items-center">
            <Image
  src="/images/logo.png"
  alt="PrintMitra"
  priority
  width={220}
  height={68}
  className="
    w-auto
    h-17
    sm:h-17
    md:h-14
    lg:h-16
    xl:h-20
    object-contain
    -ml-5
    sm:-ml-4
    md:-ml-6
  "
/>
          </Link>

          <div className="flex items-center gap-3">
            {authStatus === "loading" ? (
              <span className="text-sm text-gray-400">
                Checking account...
              </span>
            ) : user ? (
              <>
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Notifications"
                    aria-expanded={notificationsOpen}
                    onClick={() => setNotificationsOpen((open) => !open)}
                    className="relative rounded-full border border-gray-200 bg-white p-2.5 text-[#142B4A] transition hover:border-orange-300"
                  >
                    <Bell size={19} />
                    {unreadNotifications > 0 && (
                      <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#F28C28] px-1 text-[10px] font-bold text-white">
                        {unreadNotifications > 9 ? "9+" : unreadNotifications}
                      </span>
                    )}
                  </button>
                  {notificationsOpen && (
                    <div className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xl">
                      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                        <p className="text-sm font-bold text-[#142B4A]">Notifications</p>
                        {unreadNotifications > 0 && (
                          <button
                            type="button"
                            onClick={() => void markAllNotificationsRead()}
                            className="text-xs font-semibold text-[#F28C28] hover:underline"
                          >
                            Mark all read
                          </button>
                        )}
                      </div>
                      <div className="max-h-80 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className="px-4 py-8 text-center text-sm text-gray-500">
                            You are all caught up.
                          </p>
                        ) : (
                          notifications.map((notification) => (
                            <button
                              type="button"
                              key={notification.id}
                              onClick={() => {
                                if (!notification.read_at) {
                                  void markNotificationRead(notification.id);
                                }
                              }}
                              className={`w-full border-b border-gray-50 px-4 py-3 text-left transition hover:bg-orange-50 ${
                                notification.read_at ? "bg-white" : "bg-orange-50/50"
                              }`}
                            >
                              <div className="flex items-start gap-2">
                                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                                  notification.read_at ? "bg-gray-200" : "bg-[#F28C28]"
                                }`} />
                                <span className="min-w-0">
                                  <span className="block text-sm font-semibold text-gray-800">
                                    {notification.title}
                                  </span>
                                  <span className="mt-1 block text-xs leading-5 text-gray-500">
                                    {notification.message}
                                  </span>
                                  <span className="mt-1 block text-[10px] text-gray-400">
                                    {new Date(notification.created_at).toLocaleString()}
                                  </span>
                                </span>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div className="group relative">
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-full border border-gray-200 bg-white p-1.5 pr-3 transition hover:border-orange-300"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#142B4A] font-bold text-white">
                    {user.name.charAt(0).toUpperCase()}
                  </span>

                  <span className="hidden text-sm font-semibold sm:block">
                    {user.name}
                  </span>
                </button>

                <div className="invisible absolute right-0 top-full mt-2 w-52 translate-y-2 rounded-xl border border-gray-100 bg-white p-3 opacity-0 shadow-xl transition-all group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100">
                  <p className="truncate text-sm font-semibold">
                    {user.name}
                  </p>

                  <p className="mb-3 truncate text-xs text-gray-400">
                    {user.email}
                  </p>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full rounded-lg bg-gray-50 px-3 py-2 text-left text-sm text-gray-600 hover:bg-gray-100"
                  >
                    Sign out
                  </button>
                </div>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs font-semibold text-[#142B4A] shadow-sm transition hover:border-orange-300 hover:shadow-md sm:px-5 sm:text-sm"
              >
                <svg
                  viewBox="0 0 48 48"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path
                    fill="#FFC107"
                    d="M43.6 20.5H42V20H24v8h11.3C33.6 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8.1 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.2-.1-2.3-.4-3.5Z"
                  />
                  <path
                    fill="#FF3D00"
                    d="m6.3 14.7 6.6 4.8C14.7 15 19 12 24 12c3.1 0 5.9 1.2 8.1 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7Z"
                  />
                  <path
                    fill="#4CAF50"
                    d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.1 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.6 5.1C9.4 39.7 16.1 44 24 44Z"
                  />
                  <path
                    fill="#1976D2"
                    d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.2 5.6l6.2 5.2C36.9 39.1 44 34 44 24c0-1.2-.1-2.3-.4-3.5Z"
                  />
                </svg>

                <span className="hidden sm:inline">
                  Continue with Google
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <div className="mx-auto max-w-[1250px] px-4 pb-20 pt-8 sm:px-8 sm:pt-12 lg:px-10">
        <div className="min-w-0">
          {/* HERO */}
          <section className="reveal min-w-0 min-[600px]:hidden">
            <h1 className="max-w-md text-3xl font-bold leading-[1.13] tracking-tight text-[#142B4A] sm:text-4xl 2xl:text-5xl">
              <span className="block">Your documents.</span>
              <span className="mt-2 block sm:ml-8">
                Your convenience.
              </span>
              <span className="mt-2 block text-[#F28C28] sm:ml-16">
                Zero queues.
              </span>
            </h1>

            <p className="mt-6 max-w-sm text-sm leading-6 text-gray-500 sm:text-base">
              Upload your documents once and collect crisp prints from a shop
              near you.
            </p>
          </section>

          {/* UPLOAD SECTION */}
          <section
            id="upload"
            className="reveal reveal-delay-1 min-w-0"
          >
            <div className="mb-5">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Upload your documents
              </h2>

              <p className="mt-2 text-sm text-gray-500 sm:text-base">
                Select your files to get started with your print order.
              </p>
            </div>

            {/* Drop zone */}
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget as Node
                  )
                ) {
                  setDragging(false);
                }
              }}
              onDrop={handleDrop}
              onClick={handleUploadAccess}
              className={`group flex min-h-[260px] cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-5 py-10 text-center transition-all duration-300 sm:min-h-[300px] ${
                dragging
                  ? "scale-[1.01] border-[#F28C28] bg-orange-50"
                  : "border-gray-200 bg-white hover:border-orange-300 hover:bg-orange-50/30"
              }`}
            >
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 text-[#F28C28] transition duration-300 group-hover:-translate-y-1 group-hover:bg-orange-100">
                <UploadCloud size={32} strokeWidth={1.8} />
              </div>

              <h3 className="text-lg font-bold text-[#142B4A] sm:text-xl">
                Drag &amp; Drop your documents here
              </h3>

              <p className="mt-2 text-sm text-gray-400">
                or browse files from your device
              </p>

              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  handleUploadAccess();
                }}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#F28C28] px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-orange-100 transition hover:-translate-y-0.5 hover:bg-orange-600 hover:shadow-orange-200"
              >
                <UploadCloud size={18} />
                Browse Documents
              </button>

              <p className="mt-5 text-xs text-gray-400">
                PDF, JPG and PNG · Maximum 15 MB per file
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                multiple
                className="hidden"
                onChange={(event) => {
                  if (event.target.files) {
                    void handleFiles(event.target.files);
                  }

                  event.target.value = "";
                }}
              />
            </div>

            {/* Error message */}
            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-600"
              >
                {error}
              </div>
            )}

            {/* Selected documents */}
            {documents.length > 0 && (
              <div className="mt-6 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6">
                <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h3 className="font-bold text-[#142B4A]">
                    Selected Documents ({documents.length})
                  </h3>

                  <button
                    type="button"
                    onClick={handleUploadAccess}
                    className="inline-flex items-center justify-center rounded-lg border border-orange-200 px-3 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50"
                  >
                    Add another document
                  </button>
                </div>

                <div className="space-y-3">
                  {documents.map((item, index) => (
                    <div
                      key={`${item.file.name}-${index}`}
                      className="rounded-xl border border-gray-100 bg-gray-50 p-4"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          setExpandedDocumentIndex((previous) =>
                            previous === index ? null : index
                          )
                        }
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" ||
                            event.key === " "
                          ) {
                            event.preventDefault();

                            setExpandedDocumentIndex((previous) =>
                              previous === index ? null : index
                            );
                          }
                        }}
                        className="flex cursor-pointer items-start gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#F28C28]"
                      >
                        <div className="rounded-lg bg-white p-2.5 text-[#F28C28]">
                          {item.file.type === "application/pdf" ? (
                            <span className="flex h-10 w-10 flex-col items-center justify-center rounded-lg bg-red-50 text-red-500">
                              <FileText size={19} />
                              <span className="text-[8px] font-bold">
                                PDF
                              </span>
                            </span>
                          ) : (
                            <span className="flex h-10 w-10 flex-col items-center justify-center rounded-lg bg-blue-50 text-blue-500">
                              <FileImage size={19} />
                              <span className="text-[8px] font-bold">
                                IMG
                              </span>
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-gray-800">
                            {item.file.name}
                          </p>

                          <p className="mt-1 text-xs text-gray-400">
                            {formatSize(item.file.size)} · {item.pages}{" "}
                            {item.pages === 1 ? "page" : "pages"} ·{" "}
                            {item.dimensions}
                          </p>

                          <p className="mt-1 text-xs font-semibold text-[#F28C28]">
                            {item.settings.color} · {item.settings.sides} ·{" "}
                            {item.settings.paperSize} ·{" "}
                            {item.settings.copies}{" "}
                            {item.settings.copies === 1 ? "copy" : "copies"} ·
                            MRP ₹{getDocumentPrice(item).toFixed(2)}
                          </p>
                        </div>

                        <button
                          type="button"
                          aria-label={`Remove ${item.file.name}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            removeFile(index);
                          }}
                          className="rounded-lg p-2 text-gray-400 transition hover:bg-red-50 hover:text-red-500"
                        >
                          <X size={19} />
                        </button>
                      </div>

                      {expandedDocumentIndex === index && (
                        <div className="mt-4 border-t border-gray-200 pt-4">
                          <div className="mb-5 overflow-hidden rounded-2xl border border-gray-200 bg-white">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
                              <div>
                                <p className="text-sm font-bold text-[#142B4A]">
                                  Document preview
                                </p>
                                <p className="text-xs text-gray-400">
                                  {item.file.type === "application/pdf"
                                    ? `${item.pages} pages · use the PDF viewer controls to navigate`
                                    : "Original image preview"}
                                </p>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label="Zoom out"
                                  onClick={() =>
                                    setPreviewZoom((zoom) =>
                                      Math.max(0.6, zoom - 0.1)
                                    )
                                  }
                                  className="rounded-lg p-2 text-gray-500 hover:bg-gray-50"
                                >
                                  <ZoomOut size={17} />
                                </button>
                                <span className="min-w-12 text-center text-xs font-semibold text-gray-500">
                                  {Math.round(previewZoom * 100)}%
                                </span>
                                <button
                                  type="button"
                                  aria-label="Zoom in"
                                  onClick={() =>
                                    setPreviewZoom((zoom) =>
                                      Math.min(1.8, zoom + 0.1)
                                    )
                                  }
                                  className="rounded-lg p-2 text-gray-500 hover:bg-gray-50"
                                >
                                  <ZoomIn size={17} />
                                </button>
                              </div>
                            </div>
                            <div className="flex min-h-64 items-center justify-center overflow-auto bg-gray-100 p-4 sm:min-h-80">
                              <div
                                style={{
                                  width: `${previewZoom * 100}%`,
                                  height: `${previewZoom * 100}%`,
                                  minHeight: "16rem",
                                }}
                                className="flex items-center justify-center transition-all"
                              >
                                {item.file.type === "application/pdf" ? (
                                  <iframe
                                    title={`Preview of ${item.file.name}`}
                                    src={item.previewUrl}
                                    className="h-64 w-full rounded-lg bg-white shadow-sm sm:h-80"
                                  />
                                ) : (
                                  <Image
                                    src={item.previewUrl}
                                    alt={`Preview of ${item.file.name}`}
                                    width={800}
                                    height={600}
                                    unoptimized
                                    className="max-h-80 max-w-full rounded-lg object-contain shadow-sm"
                                  />
                                )}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => applySettingsToAll(index)}
                            className="mb-4 rounded-lg bg-orange-50 px-3 py-2 text-left text-sm font-semibold text-[#F28C28] transition hover:bg-orange-100"
                          >
                            Apply this document&apos;s settings to all documents
                          </button>

                          <div className="grid gap-3 min-[520px]:grid-cols-2">
                            <label className="text-xs font-semibold text-gray-500">
                              Print colour
                              <select
                                value={item.settings.color}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    color: event.target.value as PrintSettings["color"],
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                <option>Black &amp; White</option>
                                <option>Colour</option>
                              </select>
                            </label>

                            <label className="text-xs font-semibold text-gray-500">
                              Sides
                              <select
                                value={item.settings.sides}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    sides: event.target.value as PrintSettings["sides"],
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                <option>Single</option>
                                <option>Double-sided</option>
                              </select>
                            </label>

                            <label className="text-xs font-semibold text-gray-500">
                              Paper size
                              <select
                                value={item.settings.paperSize}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    paperSize: event.target.value as PrintSettings["paperSize"],
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                <option>A4</option>
                                <option>A3</option>
                                <option>Letter</option>
                              </select>
                            </label>

                            <label className="text-xs font-semibold text-gray-500">
                              Orientation
                              <select
                                value={item.settings.orientation}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    orientation: event.target.value as PrintSettings["orientation"],
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                <option>Portrait</option>
                                <option>Landscape</option>
                              </select>
                            </label>

                            <label className="text-xs font-semibold text-gray-500">
                              Copies
                              <select
                                value={item.settings.copies}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    copies: Number(event.target.value),
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(
                                  (copy) => (
                                    <option key={copy} value={copy}>
                                      {copy}
                                    </option>
                                  )
                                )}
                              </select>
                            </label>

                            <label className="text-xs font-semibold text-gray-500">
                              Page range
                              <select
                                value={item.settings.pageRange}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    pageRange: event.target.value as PrintSettings["pageRange"],
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                <option>All pages</option>
                                <option>Custom pages</option>
                              </select>

                              {item.settings.pageRange === "Custom pages" && (
                                <input
                                  type="text"
                                  aria-label="Custom page range"
                                  placeholder="e.g. 1-3, 5"
                                  value={item.settings.customPageRange}
                                  onChange={(event) =>
                                    updateDocumentSettings(index, {
                                      customPageRange: event.target.value,
                                    })
                                  }
                                  className="mt-2 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                                />
                              )}
                            </label>

                            <label className="text-xs font-semibold text-gray-500">
                              Paper quality
                              <select
                                value={item.settings.quality}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    quality: event.target.value as PrintSettings["quality"],
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                <option>Standard</option>
                                <option>Premium</option>
                              </select>
                            </label>

                            <label className="text-xs font-semibold text-gray-500">
                              Binding
                              <select
                                value={item.settings.binding}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    binding: event.target.value as PrintSettings["binding"],
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                <option>None</option>
                                <option>Spiral</option>
                                <option>Stapling</option>
                              </select>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={documents.length === 0}
                  onClick={() => {
                    setError("");
                    setCheckoutStage("summary");
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#142B4A] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#1d3d66] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Review document summary
                  <ArrowUpRight size={18} />
                </button>

                <p className="mt-3 text-center text-xs text-gray-400">
                  Every document keeps its own print settings.
                </p>
              </div>
            )}
          </section>
        </div>

        {/* HOW IT WORKS */}
        <section
          id="how-it-works"
          className="reveal reveal-delay-2 mb-20 mt-16 lg:mt-24"
        >
          <div className="mb-8 text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-[#F28C28]">
              Simple process
            </p>

            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
              How PrintMitra works
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {[
              {
                number: "01",
                title: "Upload",
                description:
                  "Choose your documents and upload them securely.",
                icon: UploadCloud,
              },
              {
                number: "02",
                title: "Choose a shop",
                description:
                  "Select your preferred printing shop and settings.",
                icon: Printer,
              },
              {
                number: "03",
                title: "Collect",
                description:
                  "Track your order and collect using your OTP.",
                icon: CheckCircle2,
              },
            ].map((item) => {
              const Icon = item.icon;
              const isUploadStep = item.number === "01";

              return (
                <button
                  key={item.number}
                  type="button"
                  onClick={isUploadStep ? goToUpload : undefined}
                  className={`w-full rounded-2xl border border-gray-100 bg-white p-5 text-left sm:p-7 ${
                    isUploadStep
                      ? "transition duration-300 hover:-translate-y-1 hover:border-orange-200 hover:shadow-lg"
                      : "cursor-default"
                  }`}
                >
                  <div className="mb-5 flex items-center justify-between">
                    <div className="rounded-xl bg-orange-50 p-3 text-[#F28C28]">
                      <Icon size={24} />
                    </div>

                    <span className="text-2xl font-bold text-gray-100">
                      {item.number}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold">{item.title}</h3>

                  <p className="mt-2 text-sm leading-6 text-gray-500">
                    {item.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* RECENT ORDERS */}
        <section
          id="orders"
          className="reveal reveal-delay-3 scroll-mt-28"
        >
          <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-[#F28C28]">
                Your activity
              </p>

              <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                Recent Orders
              </h2>

              <p className="mt-2 text-sm text-gray-500">
                Keep track of your printing history and collection OTPs.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
              {authStatus === "authenticated" && (
                <button
                  type="button"
                  onClick={() => setOrdersRefreshToken((value) => value + 1)}
                  disabled={isLoadingOrders}
                  className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-600 transition hover:border-orange-200 hover:text-[#F28C28] disabled:opacity-50"
                >
                  <RefreshCw size={16} className={isLoadingOrders ? "animate-spin" : ""} />
                  Refresh
                </button>
              )}
              {orders.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowAllOrders((previous) => !previous)}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#F28C28] transition hover:gap-3"
                >
                  {showAllOrders ? "Show less" : "View all history"}
                  <ChevronRight size={18} className={`transition-transform ${showAllOrders ? "rotate-90" : ""}`} />
                </button>
              )}
            </div>
          </div>

          {authStatus === "loading" || isLoadingOrders ? (
            <div className="rounded-2xl border border-gray-100 bg-white p-10 text-center text-sm text-gray-500">
              Loading your orders...
            </div>
          ) : authStatus !== "authenticated" ? (
            <div className="rounded-2xl border border-gray-100 bg-white px-5 py-10 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-[#F28C28]">
                <KeyRound size={26} />
              </div>

              <h3 className="mt-4 text-lg font-bold">
                Sign in to view your orders
              </h3>

              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-500">
                Your printing history and collection OTPs are securely linked to your Google account.
              </p>

              <button
                type="button"
                onClick={handleGoogleLogin}
                className="mt-5 rounded-xl bg-[#142B4A] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1d3d66]"
              >
                Continue with Google
              </button>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-gray-100 bg-white px-5 py-10 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-[#F28C28]">
                <FileText size={26} />
              </div>

              <h3 className="mt-4 text-lg font-bold">
                No orders yet
              </h3>

              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-500">
                Your orders will appear here after you place your first print order.
              </p>

              <button
                type="button"
                onClick={goToUpload}
                className="mt-5 rounded-xl bg-[#F28C28] px-6 py-3 text-sm font-semibold text-white transition hover:bg-orange-600"
              >
                Upload a document
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {ordersToShow.map((order) => {
                const canShowOtp =
                  order.status === "Pending" &&
                  Boolean(order.otp);

                const statusClasses =
                  order.status === "Completed"
                    ? "bg-green-50 text-green-700"
                    : order.status === "Rejected"
                      ? "bg-red-50 text-red-700"
                      : order.status === "Expired"
                        ? "bg-gray-100 text-gray-600"
                        : "bg-orange-50 text-orange-700";

                return (
                  <article
                    key={order.id}
                    className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition duration-300 hover:border-orange-100 hover:shadow-md sm:p-6"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="rounded-xl bg-red-50 p-3 text-red-500">
                          <FileText size={23} />
                        </div>

                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-[#142B4A] sm:text-base">
                            {order.document}
                          </h3>

                          <p className="mt-1 text-xs text-gray-400">
                            Order ID: {order.id}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${statusClasses}`}
                      >
                        {order.status === "Completed" ? (
                          <CheckCircle2 size={14} />
                        ) : (
                          <Clock3 size={14} />
                        )}

                        {order.status}
                      </span>
                    </div>

                    <div className="mt-6 grid grid-cols-1 gap-x-4 gap-y-5 border-t border-gray-100 pt-5 min-[420px]:grid-cols-2 sm:grid-cols-4">
                      <div>
                        <p className="text-xs text-gray-400">
                          Printing Shop
                        </p>

                        <p className="mt-1 text-sm font-semibold text-gray-700">
                          {order.shop}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-gray-400">
                          Pages / Copies
                        </p>

                        <p className="mt-1 text-sm font-semibold text-gray-700">
                          {order.pages} / {order.copies}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-gray-400">
                          Order Amount (MRP)
                        </p>

                        <p className="mt-1 text-sm font-bold text-[#142B4A]">
                          ₹{order.amount.toFixed(2)}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-gray-400">
                          Order Date
                        </p>

                        <p className="mt-1 text-sm font-semibold text-gray-700">
                          {order.date}
                        </p>
                      </div>
                    </div>

                    {/* Only active pending orders show an OTP. */}
                    <div className="mt-5 flex flex-col justify-between gap-3 rounded-xl bg-[#F8FAFC] p-4 sm:flex-row sm:items-center">
                      <div>
                        <p className="text-xs font-semibold text-gray-500">
                          {canShowOtp
                            ? "Collection OTP"
                            : "Collection verification"}
                        </p>

                        {canShowOtp ? (
                          <div className="mt-2 flex gap-2">
                            {order.otp.split("").map((digit, index) => (
                              <span
                                key={index}
                                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#142B4A] text-sm font-bold text-white"
                              >
                                {digit}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 text-sm font-semibold text-gray-500">
                            {order.status === "Completed"
                              ? "Order completed"
                              : order.status === "Rejected"
                                ? "Order rejected"
                                : "OTP unavailable"}
                          </p>
                        )}
                      </div>

                      <p className="text-xs leading-5 text-gray-400 sm:max-w-[180px] sm:text-right">
                        {canShowOtp
                          ? "Show this OTP to the printing shop when collecting your order."
                          : order.status === "Completed"
                            ? "This order has been completed."
                            : order.status === "Rejected"
                              ? "This order was rejected."
                              : "This order is no longer available for collection."}
                      </p>
                    </div>
                    <button type="button" onClick={() => void viewOrderDetails(order.id)} className="mt-4 text-sm font-semibold text-[#F28C28] hover:underline">
                      {detailLoading ? "Loading details..." : "View order details"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}

          {showAllOrders && orders.length > 0 && (
            <div className="mt-5 rounded-xl bg-orange-50 p-4 text-center text-sm text-orange-700">
              You are viewing your order history.
            </div>
          )}
        </section>

        {detailOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 px-4">
            <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-[#142B4A]">Order details</h2>
                <button type="button" onClick={() => setDetailOrder(null)} className="text-gray-400"><X size={20} /></button>
              </div>
              <p className="mt-2 text-sm text-gray-500">Order PM-{String(detailOrder.order.id)} · {String(detailOrder.order.shop_name)}</p>
              <div className="mt-5 space-y-3">
                {detailOrder.documents.map((document) => (
                  <div key={String(document.id)} className="rounded-xl border border-gray-100 p-4">
                    <p className="font-semibold text-gray-800">{String(document.file_name)}</p>
                    <p className="mt-1 text-xs text-gray-500">{String(document.pages)} pages · {String(document.dimensions)} · ₹{String(document.price)}</p>
                    <p className="mt-2 text-xs text-gray-500">Settings: {String(document.settings_json)}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* FOOTER */}
        <footer className="mt-20 border-t border-gray-200 pt-10">
          <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-4">
            <div>
              <p className="text-lg font-bold text-[#142B4A]">
                PrintMitra
              </p>

              <p className="mt-2 max-w-xs text-sm leading-6 text-gray-500">
                Print Anytime. Collect Instantly. Simple, reliable printing
                for students and busy teams.
              </p>
            </div>

            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">
                Learn more
              </h2>

              <nav className="mt-3 flex flex-col items-start gap-2 text-sm text-gray-500">
                <Link className="hover:text-[#F28C28]" href="/about">
                  About PrintMitra
                </Link>

                <Link
                  className="hover:text-[#F28C28]"
                  href="/how-it-works"
                >
                  How it works
                </Link>

                <Link className="hover:text-[#F28C28]" href="/privacy">
                  Privacy policy
                </Link>

                <Link className="hover:text-[#F28C28]" href="/terms">
                  Terms &amp; conditions
                </Link>
              </nav>
            </div>

            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">
                Need help?
              </h2>

              <nav className="mt-3 flex flex-col items-start gap-2 text-sm text-gray-500">
                <Link className="hover:text-[#F28C28]" href="/help">
                  Help center
                </Link>

                <Link className="hover:text-[#F28C28]" href="/contact">
                  Customer service
                </Link>

                <a
                  className="hover:text-[#F28C28]"
                  href="mailto:support@printmitra.example"
                >
                  Email support
                </a>
              </nav>
              {user && (
                <div className="mt-4">
                  <button type="button" onClick={() => setComplaintOpen((open) => !open)} className="text-sm font-semibold text-[#F28C28] hover:underline">
                    Report an order problem
                  </button>
                  {complaintOpen && (
                    <div className="mt-3 w-full max-w-sm space-y-2">
                      <input value={studentComplaint.subject} onChange={(event) => setStudentComplaint({ ...studentComplaint, subject: event.target.value })} placeholder="Complaint subject" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
                      <input value={studentComplaint.order_id} onChange={(event) => setStudentComplaint({ ...studentComplaint, order_id: event.target.value })} placeholder="Order ID (optional)" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
                      <textarea value={studentComplaint.description} onChange={(event) => setStudentComplaint({ ...studentComplaint, description: event.target.value })} placeholder="Describe the problem" rows={3} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
                      <button type="button" onClick={() => void submitStudentComplaint()} className="rounded-lg bg-[#142B4A] px-3 py-2 text-xs font-semibold text-white">Submit complaint</button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">Portals</h2>

              <nav className="mt-3 flex flex-col items-start gap-2 text-sm text-gray-500">
                <Link className="hover:text-[#F28C28]" href="/shopkeeper/login">
                  Shopkeeper login
                </Link>

                <Link className="hover:text-[#F28C28]" href="/admin/login">
                  Admin login
                </Link>
              </nav>
            </div>

            <div className="sm:col-span-2 xl:col-span-4">
              <h2 className="text-sm font-bold text-[#142B4A]">Follow us</h2>

              <nav className="mt-3 flex flex-wrap items-start gap-x-5 gap-y-2 text-sm text-gray-500">
                <a
                  className="hover:text-[#F28C28]"
                  href="https://www.instagram.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  Instagram
                </a>

                <a
                  className="hover:text-[#F28C28]"
                  href="https://twitter.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  Twitter / X
                </a>

                <a
                  className="hover:text-[#F28C28]"
                  href="https://www.linkedin.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  LinkedIn
                </a>
              </nav>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-gray-200 pt-5 text-xs text-gray-400 sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 PrintMitra. All rights reserved.</p>
            <p>Made for easier, queue-free printing.</p>
          </div>
        </footer>
      </div>
    </main>
  );
}
