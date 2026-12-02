"use client";

import Image from "next/image";
import {
  MoreVertical,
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
  MapPin,
  ChevronDown,
  AlertCircle,
  CircleHelp,
  Search,
  Copy,
} from "lucide-react";
import { signIn, signOut, useSession } from "next-auth/react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatUtcDateTime } from "@/lib/date-format";

type PrintOrder = {
  id: string;
  rawId: string;
  document: string;
  documentCount: number;
  mimeTypes: string;
  shop: string;
  createdAt: string;
  pages: number;
  copies: number;
  otp: string;
  amount: number;
  status: "Pending" | "Completed" | "Rejected" | "Expired";
  expiresAt: string;
  completedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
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
  document_count: number | string;
  mime_types: string | null;
  shop: string;
  created_at: string;
  pages?: number | string;
  copies?: number | string;
  otp: string | null;
  amount: number | string;
  status: PrintOrder["status"];
  expires_at: string;
  completed_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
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

function formatOrderId(id: string | number) {
  return `PM-${String(id).padStart(3, "0")}`;
}

function formatFileTypes(mimeTypes: string) {
  const labels = mimeTypes
    .split(",")
    .filter(Boolean)
    .map((mimeType) => {
      switch (mimeType.toLowerCase()) {
        case "application/pdf":
          return "PDF";
        case "image/png":
          return "PNG";
        case "image/jpeg":
          return "JPG";
        case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
          return "DOCX";
        default:
          return mimeType.split("/").pop()?.toUpperCase() || "File";
      }
    });

  return Array.from(new Set(labels)).join(", ") || "Files";
}

function parsePrintSettings(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : null;
    } catch {
      return null;
    }
  }

  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

const MAX_TOTAL_UPLOAD_BYTES = 100 * 1024 * 1024;

type SupportedFileKind = "pdf" | "docx" | "image";

const getSupportedFileKind = (file: File): SupportedFileKind | null => {
  const extension = file.name.split(".").pop()?.toLowerCase();

  if (extension === "pdf" || file.type === "application/pdf") {
    return "pdf";
  }

  if (
    extension === "docx" ||
    file.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }

  if (
    ["jpg", "jpeg", "png"].includes(extension || "") ||
    ["image/jpeg", "image/png"].includes(file.type)
  ) {
    return "image";
  }

  return null;
};

const walkthroughSteps = [
  {
    number: "01",
    title: "Choose your shop",
    description:
      "Select an active printing shop. You can change your selected shop anytime before placing your order.",
    icon: Printer,
  },
  {
    number: "02",
    title: "Upload your documents",
    description: (
      <span className="inline-block text-left">
        a) Choose a PDF, DOCX, JPG, or PNG from your device.
        <br />
        b) Upload one or more documents at once.
        <br />
        c) Configure your printing settings.
      </span>
    ),
    icon: UploadCloud,
  },
  {
    number: "03",
    title: "Share your OTP",
    description:
      "Get your OTP after placing the order. Show it at the selected shop when collecting your prints.",
    icon: KeyRound,
  },
];

export default function StudentDashboard() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const documentsRef = useRef<UploadedDocument[]>([]);

  // Highlight state for the guided workflow sections
  const [highlightShop, setHighlightShop] = useState(false);
  const [highlightUpload, setHighlightUpload] = useState(false);
  const [highlightOrders, setHighlightOrders] = useState(false);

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
  const [ordersSearch, setOrdersSearch] = useState("");
  const [ordersFilter, setOrdersFilter] = useState<"all" | "active" | "completed" | "rejected">("all");
  const [copiedOtpOrderId, setCopiedOtpOrderId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const [error, setError] = useState("");

  const [walkthroughStep, setWalkthroughStep] = useState(0);
  const [walkthroughMode, setWalkthroughMode] = useState<
    "auto" | "manual" | "dismissed"
  >("auto");
  const walkthroughOpen =
    walkthroughMode === "manual" ||
    (walkthroughMode === "auto" && authStatus === "unauthenticated");

  const [expandedDocumentIndex, setExpandedDocumentIndex] =
    useState<number | null>(0);

  const [applySettingsConfirmed, setApplySettingsConfirmed] =
    useState(false);

  const [ordersRefreshToken, setOrdersRefreshToken] = useState(0);

  const [checkoutStage, setCheckoutStage] = useState<
    "editing" | "summary" | "otp" | "dashboard"
  >("editing");

  const [selectedShop, setSelectedShop] = useState("");
  const [showShopMenu, setShowShopMenu] = useState(false);
  const [shopMenuOpen, setShopMenuOpen] = useState(false);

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
  const [studentComplaint, setStudentComplaint] = useState({
    subject: "",
    description: "",
    order_id: "",
  });

  const [detailOrder, setDetailOrder] = useState<{
    order: Record<string, unknown>;
    documents: Array<Record<string, unknown>>;
  } | null>(null);

  const [detailLoading, setDetailLoading] = useState(false);

  const selectedShopData = shops.find(
    (shop) => shop.name === selectedShop
  );

  const availableShops = shops.filter((shop) => shop.isOpen);

  // Scroll reveal animation.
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
          id: formatOrderId(order.id),
          rawId: String(order.id),
          document: order.document || "Print order",
          documentCount: Number(order.document_count || 0),
          mimeTypes: order.mime_types || "",
          shop: order.shop,
          createdAt: order.created_at,
          pages: Number(order.pages || 0),
          copies: Number(order.copies || 0),
          otp: order.otp || "",
          amount: Number(order.amount || 0),
          status: order.status,
          expiresAt: order.expires_at,
          completedAt: order.completed_at,
          rejectedAt: order.rejected_at,
          rejectionReason: order.rejection_reason,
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
      const response = await fetch("/api/me/notifications", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result?.error || "Could not load notifications."
        );
      }

      setNotifications(
        Array.isArray(result.notifications)
          ? result.notifications
          : []
      );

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

    const timer = window.setTimeout(
      () => void loadNotifications(),
      0
    );

    const interval = window.setInterval(
      () => void loadNotifications(),
      30_000
    );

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

      if (!response.ok) {
        throw new Error("Could not update notification.");
      }

      setNotifications((current) =>
        current.map((notification) =>
          String(notification.id) === String(id)
            ? {
                ...notification,
                read_at: new Date().toISOString(),
              }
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

      if (!response.ok) {
        throw new Error("Could not update notifications.");
      }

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

      if (!response.ok) {
        throw new Error(
          result.error || "Could not submit complaint."
        );
      }

      setStudentComplaint({
        subject: "",
        description: "",
        order_id: "",
      });

      setComplaintOpen(false);
      setError("Your complaint was sent to PrintMitra support.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not submit complaint."
      );
    }
  };

  const viewOrderDetails = async (orderId: string) => {
    setDetailLoading(true);

    try {
      const response = await fetch(
        `/api/me/orders/${orderId}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Could not load order details."
        );
      }

      setDetailOrder(result);
    } catch (requestError) {
      const message = requestError instanceof Error
        ? requestError.message
        : "Could not load order details.";
      setError(message);
    } finally {
      setDetailLoading(false);
    }
  };

  const copyOrderOtp = async (order: PrintOrder) => {
    try {
      await navigator.clipboard.writeText(order.otp);
      setCopiedOtpOrderId(order.rawId);
      window.setTimeout(() => {
        setCopiedOtpOrderId((current) => current === order.rawId ? null : current);
      }, 1800);
    } catch {
      setError("Could not copy the OTP. Please copy it manually.");
    }
  };

  // Load active printing shops.
  useEffect(() => {
    let cancelled = false;

    const loadShops = async () => {
      setIsLoadingShops(true);

      try {
        const response = await fetch("/api/shops", {
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok || !result?.data?.shops) {
          throw new Error(
            result?.error?.message ||
              "Could not load printing shops."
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
        if (!cancelled) {
          setIsLoadingShops(false);
        }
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

  const handleGoogleLogin = async () => {
    setError("");

    try {
      await signIn("google", {
        redirectTo: "/",
      });
    } catch {
      setError(
        "Google sign-in could not be started. Please try again."
      );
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
  const inspectFile = async (
    file: File
  ): Promise<UploadedDocument> => {
    const fileKind = getSupportedFileKind(file);

    if (fileKind === "pdf") {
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

    if (fileKind === "docx") {
      return {
        file,
        pages: 1,
        dimensions: "Word document",
        settings: { ...defaultPrintSettings },
        storageId: "",
        previewUrl: URL.createObjectURL(file),
      };
    }

    const dimensions = await new Promise<string>((resolve) => {
      const image = new window.Image();
      const objectUrl = URL.createObjectURL(file);

      image.onload = () => {
        resolve(
          `${image.naturalWidth} × ${image.naturalHeight} px`
        );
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

  // Validate and upload selected files.
  const handleFiles = async (selectedFiles: FileList | File[]) => {
    setError("");

    const incomingFiles = Array.from(selectedFiles);
    const invalidFiles: string[] = [];
    const validFiles: File[] = [];

    incomingFiles.forEach((file) => {
      if (!getSupportedFileKind(file)) {
        invalidFiles.push(
          `${file.name}: Unsupported format. Use PDF, DOCX, JPG or PNG.`
        );
      } else {
        validFiles.push(file);
      }
    });

    const existingBytes = documents.reduce(
      (total, document) => total + document.file.size,
      0
    );

    const incomingBytes = validFiles.reduce(
      (total, file) => total + file.size,
      0
    );

    if (existingBytes + incomingBytes > MAX_TOTAL_UPLOAD_BYTES) {
      const remainingBytes = Math.max(
        0,
        MAX_TOTAL_UPLOAD_BYTES - existingBytes
      );

      const remainingMb = (
        remainingBytes /
        (1024 * 1024)
      ).toFixed(2);

      invalidFiles.push(
        `The total document limit is 100 MB. You can add up to ${remainingMb} MB more. Remove a document or choose smaller files.`
      );

      validFiles.length = 0;
    }

    if (invalidFiles.length > 0) {
      setError(invalidFiles.join(" "));
    }

    if (validFiles.length === 0) return;

    try {
      const inspectedFiles = await Promise.all(
        validFiles.map(inspectFile)
      );

      const formData = new FormData();

      validFiles.forEach((file) => {
        formData.append("files", file);
      });

      const uploadResponse = await fetch(
        "/api/documents/upload",
        {
          method: "POST",
          body: formData,
        }
      );

      const uploadResult = await uploadResponse.json();

      if (
        !uploadResponse.ok ||
        !uploadResult?.data?.documents
      ) {
        throw new Error(
          uploadResult?.error?.message ||
            uploadResult?.error ||
            "Could not upload documents."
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
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not inspect or upload one or more selected files."
      );
    }
  };

  const removeFile = (index: number) => {
    setDocuments((previous) => {
      const removed = previous[index];

      if (removed) {
        URL.revokeObjectURL(removed.previewUrl);
      }

      return previous.filter((_, i) => i !== index);
    });

    setExpandedDocumentIndex((previous) => {
      if (previous === null || previous === index) return null;
      return previous > index ? previous - 1 : previous;
    });
  };

  const handleDrop = (
    event: React.DragEvent<HTMLDivElement>
  ) => {
    event.preventDefault();
    setDragging(false);

    if (authStatus !== "authenticated") {
      setShowLoginPrompt(true);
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
        if (documentIndex !== index) return item;

        return {
          ...item,
          settings: {
            ...item.settings,
            ...settings,
          },
        };
      })
    );
  };

  
const applySettingsToAll = (index: number) => {
  const source = documents[index];

  if (!source || documents.length < 2) return;

  // Validate the source document's custom page range.
  if (
    source.settings.pageRange === "Custom pages" &&
    getSelectedPageCount(source.settings, source.pages) === 0
  ) {
    setError(
      `Invalid page range for "${source.file.name}". Please correct it before applying settings.`
    );
    setApplySettingsConfirmed(false);
    return;
  }

  // Check whether the source page range exists in every document.
  if (source.settings.pageRange === "Custom pages") {
    const incompatibleDocument = documents.find(
      (item) =>
        item !== source &&
        getSelectedPageCount(source.settings, item.pages) === 0
    );

    if (incompatibleDocument) {
      setError(
        `Cannot apply page range "${source.settings.customPageRange}" to "${incompatibleDocument.file.name}". It has only ${incompatibleDocument.pages} pages. Please change the page range or configure this document separately.`
      );
      setApplySettingsConfirmed(false);
      return;
    }
  }

  // Apply settings to every document.
  setDocuments((previous) =>
    previous.map((item) => ({
      ...item,
      settings: { ...source.settings },
    }))
  );

  setError("");
  setApplySettingsConfirmed(true);
};


  const getSelectedPageCount = (
    settings: PrintSettings,
    totalPages: number
  ) => {
    if (settings.pageRange === "All pages") {
      return totalPages;
    }

    const selected = new Set<number>();

    for (const part of settings.customPageRange.split(",")) {
      const segment = part.trim();
      const range = segment.match(/^(\d+)\s*-\s*(\d+)$/);
      const single = segment.match(/^(\d+)$/);

      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);

        if (
          start < 1 ||
          end < start ||
          end > totalPages
        ) {
          return 0;
        }

        for (
          let page = start;
          page <= end;
          page += 1
        ) {
          selected.add(page);
        }
      } else if (single) {
        const page = Number(single[1]);

        if (page < 1 || page > totalPages) {
          return 0;
        }

        selected.add(page);
      } else {
        return 0;
      }
    }

    return selected.size;
  };

  // Calculate each document's estimated price.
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
      settings.quality === "Premium"
        ? prices?.premiumFee ?? 5
        : 0;

    const bindingFee =
      settings.binding === "None"
        ? 0
        : settings.binding === "Spiral"
          ? prices?.spiralBindingFee ?? 35
          : prices?.staplingFee ?? 20;

    const paperMultiplier =
      settings.paperSize === "A3"
        ? prices?.a3Multiplier ?? 1.5
        : 1;

    const selectedPages = getSelectedPageCount(
      settings,
      item.pages
    );

    return (
      Math.round(
        (
          selectedPages *
            settings.copies *
            baseRate *
            sideMultiplier *
            paperMultiplier +
          qualityFee +
          bindingFee
        ) * 100
      ) / 100
    );
  };

  const totalAmount = documents.reduce(
    (total, item) => total + getDocumentPrice(item),
    0
  );

  // Save order. The server generates and returns the OTP.
  const saveOrderAndLoadDashboard = async () => {
    if (authStatus !== "authenticated" || !user) {
      setError(
        "Please sign in with Google before placing an order."
      );
      return;
    }

    if (!documents.length) {
      setError("Please upload at least one document.");
      return;
    }

    if (!selectedShop) {
      setError("Please select a printing shop.");
      setShopMenuOpen(true);
      setCheckoutStage("editing");
      return;
    }

    const hasInvalidRange = documents.some(
      (item) =>
        getSelectedPageCount(item.settings, item.pages) === 0
    );

    if (hasInvalidRange) {
      setError(
        "Please enter a valid custom page range for every document."
      );
      return;
    }

    setIsSavingOrder(true);
    setError("");

    try {
      // DEBUG: Check how many documents are being sent
console.log("Selected documents count:", documents.length);

console.log(
  "Selected document names:",
  documents.map((item) => item.file.name)
);

console.log("Maximum allowed:", 10);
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

      if (!result.otp || !result.orderId || !result.expiresAt) {
        throw new Error(
          "The order was created, but its confirmation details were missing. Refresh your order history."
        );
      }

      const orderId = String(result.orderId);
      const serverOtp = String(result.otp);

      setCreatedOtp(serverOtp);
      setCreatedOrderId(`PM-${orderId}`);

      const newOrder: PrintOrder = {
        id: formatOrderId(orderId),
        rawId: String(orderId),
        document: documents
          .map((item) => item.file.name)
          .join(", "),
        documentCount: documents.length,
        mimeTypes: documents.map((item) => item.file.type).join(","),
        shop: selectedShop,
        createdAt: new Date().toISOString(),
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
        expiresAt: String(result.expiresAt),
        completedAt: null,
        rejectedAt: null,
        rejectionReason: null,
      };

      setOrders((previous) => [newOrder, ...previous]);
setShowAllOrders(true);

// Clear the local document draft after successful order creation.
documents.forEach((item) => {
  URL.revokeObjectURL(item.previewUrl);
});

setDocuments([]);
setExpandedDocumentIndex(null);
setApplySettingsConfirmed(false);
setPreviewZoom(1);

if (fileInputRef.current) {
  fileInputRef.current.value = "";
}

setError("");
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

  const searchTerm = ordersSearch.trim().toLowerCase();
  const filteredOrders = orders
    .filter((order) => {
      if (ordersFilter === "active" && order.status !== "Pending") return false;
      if (ordersFilter === "completed" && order.status !== "Completed") return false;
      if (ordersFilter === "rejected" && order.status !== "Rejected") return false;
      if (!searchTerm) return true;
      return order.id.toLowerCase().includes(searchTerm) ||
        (searchTerm.replace(/\D/g, "").length > 0 &&
          order.rawId.includes(searchTerm.replace(/\D/g, ""))) ||
        order.document.toLowerCase().includes(searchTerm);
    })
    .sort((left, right) => {
      const activeDifference = Number(right.status === "Pending") - Number(left.status === "Pending");
      if (activeDifference !== 0) return activeDifference;
      return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
    });

  const ordersToShow = showAllOrders
    ? filteredOrders
    : filteredOrders.slice(0, 3);

  const currentWalkthroughStep =
    walkthroughSteps[walkthroughStep];

  const isLastWalkthroughStep =
    walkthroughStep === walkthroughSteps.length - 1;

  const goToUpload = () => {
    document.getElementById("upload")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const openWalkthrough = () => {
    setWalkthroughStep(0);
    setWalkthroughMode("manual");
  };

  const closeWalkthrough = () => {
    setWalkthroughMode("dismissed");
  };

  const startPrintingFromWalkthrough = () => {
    closeWalkthrough();
    setShowShopMenu(true);
    document.getElementById("shop-section")?.scrollIntoView({
      behavior: "smooth",
      block: "center",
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

  const openSummary = () => {
    setError("");

    if (!documents.length) {
      setError("Please upload at least one document first.");
      return;
    }

    if (!selectedShop) {
      setError("Please select a printing shop before reviewing.");
      setShopMenuOpen(true);
      return;
    }

    const hasInvalidRange = documents.some(
      (item) =>
        getSelectedPageCount(item.settings, item.pages) === 0
    );

    if (hasInvalidRange) {
      setError(
        "Please enter a valid custom page range for every document."
      );
      return;
    }

    setCheckoutStage("summary");
  };

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#EEF4F1] text-[#142B4A]">

      {/* GLOBAL ERROR NOTIFICATION */}
{error && (
  <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] px-3 pt-3 sm:px-6 sm:pt-5">
    <div
      role="alert"
      aria-live="assertive"
      className="pointer-events-auto mx-auto flex w-full max-w-3xl items-start gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-2xl shadow-red-900/10"
    >
      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
        <AlertCircle size={20} />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-red-700">
          Please check this
        </p>

        <p className="mt-1 break-words text-sm leading-6 text-gray-700">
          {error}
        </p>
      </div>

      <button
        type="button"
        onClick={() => setError("")}
        aria-label="Dismiss notification"
        className="shrink-0 rounded-lg p-2 text-gray-400 transition hover:bg-red-50 hover:text-red-600"
      >
        <X size={19} />
      </button>
    </div>
  </div>
)}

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
        }
      `}</style>

      {/* WALKTHROUGH */}
      <AnimatePresence>
        {walkthroughOpen &&
          currentWalkthroughStep && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="fixed inset-0 z-[60] flex items-center justify-center px-4 py-6 sm:px-6"
              role="dialog"
              aria-modal="true"
              aria-labelledby="walkthrough-title"
            >
              <motion.div
                className="pointer-events-none absolute inset-0 bg-[#142B4A]/45 backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />

              <motion.div
                initial={{
                  opacity: 0,
                  y: 60,
                  scale: 0.92,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1,
                }}
                exit={{
                  opacity: 0,
                  y: 20,
                  scale: 0.98,
                }}
                transition={{
                  duration: 0.7,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="relative w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl"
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
                      onClick={closeWalkthrough}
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
                  <motion.div
                    key={currentWalkthroughStep.number}
                    initial={{ opacity: 0, x: 30 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.4 }}
                    className="flex flex-col items-center text-center"
                  >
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
                  </motion.div>

                  <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={() =>
                        walkthroughStep === 0
                          ? closeWalkthrough()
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
                          ? startPrintingFromWalkthrough()
                          : setWalkthroughStep((step) => step + 1)
                      }
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F28C28] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-orange-100"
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
              </motion.div>
            </motion.div>
          )}
      </AnimatePresence>

      {/* LOGIN PROMPT */}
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

            <h2
              id="upload-login-title"
              className="mt-5 text-2xl font-bold text-[#142B4A]"
            >
              Login before uploading
            </h2>

            <p className="mt-3 text-sm leading-6 text-gray-500">
              Please log in to upload documents and keep your
              print orders linked to your account.
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="rounded-xl bg-[#F28C28] px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-600"
              >
                Continue with Google
              </button>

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
                    Final review
                  </p>

                  <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                    Review your order
                  </h2>

                  <p className="mt-2 text-sm text-gray-500">
                    Check your selected shop, documents, settings and
                    estimated amount before confirming.
                  </p>

                  {/* Selected shop in summary */}
                  <div className="mt-6 rounded-2xl border border-orange-100 bg-orange-50/60 p-4">
                    <div className="flex items-center gap-3">
                      {selectedShopData?.imageUrl ? (
                        <img
                          src={selectedShopData.imageUrl}
                          alt={selectedShopData.name}
                          className="h-12 w-12 rounded-xl object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-[#F28C28]">
                          <Printer size={22} />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">
                          Selected printing shop
                        </p>
                        <p className="mt-1 font-bold text-[#142B4A]">
                          {selectedShop}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          {selectedShopData?.address ||
                            "Address unavailable"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutStage("editing");
                        setShopMenuOpen(true);
                      }}
                      className="mt-3 text-sm font-semibold text-[#C66A12] hover:underline"
                    >
                      Change printing shop
                    </button>
                  </div>

                  <div className="mt-6 space-y-3">
                    {documents.map((item, index) => (
                      <div
                        key={`${item.file.name}-${index}`}
                        className="rounded-xl bg-[#EEF4F1] p-4"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="truncate font-semibold">
                              {item.file.name}
                            </p>

                            <p className="mt-1 text-xs text-gray-500">
                              {item.pages} pages · {item.settings.color} ·{" "}
                              {item.settings.sides} ·{" "}
                              {item.settings.paperSize}
                            </p>

                            <p className="mt-1 text-xs text-gray-500">
                              {item.settings.orientation} ·{" "}
                              {item.settings.copies}{" "}
                              {item.settings.copies === 1
                                ? "copy"
                                : "copies"}{" "}
                              · {item.settings.quality} ·{" "}
                              {item.settings.binding}
                            </p>

                            {item.settings.pageRange === "Custom pages" && (
                              <p className="mt-1 text-xs text-gray-500">
                                Pages: {item.settings.customPageRange}
                              </p>
                            )}
                          </div>

                          <p className="shrink-0 font-bold text-[#142B4A]">
                            ₹{getDocumentPrice(item).toFixed(2)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-gray-100 pt-4 font-bold">
                    <span>Total MRP</span>
                    <span className="text-lg text-[#F28C28]">
                      ₹{totalAmount.toFixed(2)}
                    </span>
                  </div>

                  {authStatus !== "authenticated" && (
                    <div className="mt-5 rounded-xl border border-orange-100 bg-orange-50 p-4 text-sm text-orange-800">
                      Sign in with Google before placing your order.
                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        className="mt-2 block font-bold underline"
                      >
                        Continue with Google
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={
                      !selectedShop ||
                      documents.length === 0 ||
                      isSavingOrder ||
                      authStatus !== "authenticated"
                    }
                    onClick={() => void saveOrderAndLoadDashboard()}
                    className="mt-6 w-full rounded-xl bg-[#142B4A] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#1d3d66] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isSavingOrder
                      ? "Creating your order..."
                      : "Confirm order and generate OTP"}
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
                    Show this OTP at {selectedShop} when collecting
                    your prints.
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
                    Keep this OTP private and share it only with the
                    printing shop when collecting your order.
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
              className="h-17 w-auto object-contain -ml-5 sm:-ml-4 md:-ml-6"
            />
          </Link>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={openWalkthrough}
              aria-label="Open the PrintMitra walkthrough"
              className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold text-[#142B4A] transition hover:border-orange-300 hover:text-[#F28C28]"
            >
              <CircleHelp size={18} />
              <span className="hidden sm:inline">Walkthrough</span>
            </button>

            {authStatus === "loading" ? (
              <span className="text-sm text-gray-400">
                Checking account...
              </span>
            ) : user ? (
              <>
                {/* Notifications */}
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Notifications"
                    aria-expanded={notificationsOpen}
                    onClick={() =>
                      setNotificationsOpen((open) => !open)
                    }
                    className="relative rounded-full border border-gray-200 bg-white p-2.5 text-[#142B4A] transition hover:border-orange-300"
                  >
                    <Bell size={19} />

                    {unreadNotifications > 0 && (
                      <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#F28C28] px-1 text-xs font-bold text-white">
                        {unreadNotifications > 9
                          ? "9+"
                          : unreadNotifications}
                      </span>
                    )}
                  </button>

                  {notificationsOpen && (
                    <div className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xl">
                      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                        <p className="text-sm font-bold text-[#142B4A]">
                          Notifications
                        </p>

                        {unreadNotifications > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              void markAllNotificationsRead()
                            }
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
                                  void markNotificationRead(
                                    notification.id
                                  );
                                }
                              }}
                              className={`w-full border-b border-gray-50 px-4 py-3 text-left transition hover:bg-orange-50 ${
                                notification.read_at
                                  ? "bg-white"
                                  : "bg-orange-50/50"
                              }`}
                            >
                              <div className="flex items-start gap-2">
                                <span
                                  className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                                    notification.read_at
                                      ? "bg-gray-200"
                                      : "bg-[#F28C28]"
                                  }`}
                                />

                                <span className="min-w-0">
                                  <span className="block text-sm font-semibold text-gray-800">
                                    {notification.title}
                                  </span>

                                  <span className="mt-1 block text-xs leading-5 text-gray-500">
                                    {notification.message}
                                  </span>

                                  <span className="mt-1 block text-xs text-gray-500">
                                    {new Date(
                                      notification.created_at
                                    ).toLocaleString()}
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

                {/* Profile */}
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

            <br />
          </section>

          {/* SELECTED PRINTING SHOP */}
          {(() => {
            const currentSelectedShop = shops.find(
              (shop) => shop.name === selectedShop
            );

            return (
              <div 
                id="shop-section" 
                className="relative z-20 mb-5 rounded-2xl" 
                >
                {/* STEP 1 LABEL */}
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#F28C28]">
                  Step 1
                </p>

                <div
  className={`flex min-h-[52px] items-start justify-between gap-2 rounded-xl border border-[#d5dce7] bg-white px-3.5 py-3 shadow-sm transition-all duration-300 sm:items-center ${
    highlightShop
      ? "ring-4 ring-[#F28C28] ring-offset-2"
      : ""
  }`}
>
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <MapPin className="mt-0.5 h-[17px] w-[17px] shrink-0 text-[#f28c28] sm:mt-0" />

                    <p className="text-sm text-slate-600">
                      Printing at{" "}
                      <span className="font-semibold text-slate-900 break-words">
                        {currentSelectedShop?.name || "Select a printing shop"}
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowShopMenu((prev) => !prev)}
                    className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-[#f28c28] transition hover:bg-[#f28c28]/10"
                  >
                    {currentSelectedShop ? "Change" : "Choose shop"}
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        showShopMenu ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>

                {/* SHOP SELECTION MENU */}
                {showShopMenu && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                    <div className="border-b border-slate-100 px-4 py-3">
                      <p className="text-sm font-semibold text-slate-900">
                        Choose printing shop
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Select where you want to collect your documents.
                      </p>
                    </div>

                    <div className="max-h-64 overflow-y-auto p-2">
                      {shops.length === 0 ? (
                        <p className="px-3 py-4 text-center text-sm text-slate-500">
                          No printing shops available.
                        </p>
                      ) : (
                        shops.map((shop) => (
                          <button
                            key={shop.id}
                            type="button"
                            disabled={!shop.isOpen}
                            onClick={() => {
                              setSelectedShop(shop.name);
                              setShowShopMenu(false);
                            }}
                            className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left transition ${
                              selectedShop === shop.name
                                ? "bg-[#f28c28]/10"
                                : "hover:bg-slate-50"
                            } ${
                              !shop.isOpen
                                ? "cursor-not-allowed opacity-50"
                                : ""
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 break-words">
                                {shop.name}
                              </p>
                              <p className="mt-1 text-xs text-slate-500 break-words">
                                {shop.address}
                              </p>
                            </div>

                            <span
                              className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${
                                shop.isOpen
                                  ? "bg-green-50 text-green-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {shop.isOpen ? "Open" : "Closed"}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          
{/* UPLOAD SECTION */}
<section
  id="upload"
  className="min-w-0 scroll-mt-24 rounded-3xl" 
>

            <div className="mb-5">
              <br />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F28C28]">
                Step 2
              </p>

              <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Upload your documents
              </h2>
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
              className={`group flex min-h-[260px] cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-5 py-10 text-center transition-all duration-300 ${
  highlightUpload
    ? "ring-4 ring-[#F28C28] ring-offset-2"
    : ""
} ${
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
                PDF, DOCX, JPG and PNG · Maximum 100 MB for total documents.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png"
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
                          {getSupportedFileKind(item.file) === "pdf" ? (
                            <span className="flex h-10 w-10 flex-col items-center justify-center rounded-lg bg-red-50 text-red-500">
                              <FileText size={19} />
                              <span className="text-xs font-bold">
                                PDF
                              </span>
                            </span>
                          ) : getSupportedFileKind(item.file) === "docx" ? (
                            <span className="flex h-10 w-10 flex-col items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                              <FileText size={19} />
                              <span className="text-xs font-bold">
                                DOCX
                              </span>
                            </span>
                          ) : (
                            <span className="flex h-10 w-10 flex-col items-center justify-center rounded-lg bg-blue-50 text-blue-500">
                              <FileImage size={19} />
                              <span className="text-xs font-bold">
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
                            {item.settings.copies === 1
                              ? "copy"
                              : "copies"}{" "}
                            · MRP ₹{getDocumentPrice(item).toFixed(2)}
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
                          {/* Document preview */}
                          <div className="mb-5 overflow-hidden rounded-2xl border border-gray-200 bg-white">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
                              <div>
                                <p className="text-sm font-bold text-[#142B4A]">
                                  Document preview
                                </p>

                                <p className="text-xs text-gray-400">
                                  {getSupportedFileKind(item.file) === "pdf"
                                    ? `${item.pages} pages · PDF preview`
                                    : getSupportedFileKind(item.file) === "docx"
                                      ? "Word document uploaded · preview is not available here"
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
                                  minHeight: "16rem",
                                }}
                                className="flex items-center justify-center transition-all"
                              >
                                {getSupportedFileKind(item.file) === "pdf" ? (
                                  <iframe
                                    title={`Preview of ${item.file.name}`}
                                    src={item.previewUrl}
                                    className="h-64 w-full rounded-lg bg-white shadow-sm sm:h-80"
                                  />
                                ) : getSupportedFileKind(item.file) === "docx" ? (
                                  <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-lg bg-white p-6 text-center sm:min-h-80">
                                    <FileText
                                      size={42}
                                      className="text-blue-600"
                                    />

                                    <p className="font-semibold text-[#142B4A]">
                                      {item.file.name}
                                    </p>

                                    <p className="text-sm text-gray-500">
                                      DOCX is uploaded and ready for printing.
                                      An in-browser preview is not available.
                                    </p>

                                    <a
                                      href={item.previewUrl}
                                      download={item.file.name}
                                      className="rounded-lg bg-[#142B4A] px-4 py-2 text-sm font-semibold text-white"
                                    >
                                      Download document
                                    </a>
                                  </div>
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

                          
{/* APPLY SETTINGS TO ALL DOCUMENTS */}
<div className="mb-4 rounded-xl border border-orange-100 bg-orange-50/60 p-3">
  <label
    className={`flex items-center gap-2 text-sm font-medium text-[#142B4A] ${
      documents.length < 2
        ? "cursor-not-allowed opacity-50"
        : "cursor-pointer"
    }`}
  >
    <input
      type="checkbox"
      checked={applySettingsConfirmed}
      disabled={documents.length < 2}
      onChange={(event) => {
        if (event.target.checked) {
          applySettingsToAll(index);
        } else {
          setApplySettingsConfirmed(false);
          setError("");
        }
      }}
      className="h-4 w-4 shrink-0 accent-[#F28C28]"
    />

    <span>
      Apply this document&apos;s print settings to all documents.
    </span>
  </label>

  {documents.length < 2 && (
    <p className="mt-2 pl-6 text-xs text-gray-500">
      Add at least one more document to use this option.
    </p>
  )}
</div>


                          {/* Document settings */}
                          <div className="grid gap-3 min-[520px]:grid-cols-2">
                            <label className="text-xs font-semibold text-gray-500">
                              Print colour
                              <select
                                value={item.settings.color}
                                onChange={(event) =>
                                  updateDocumentSettings(index, {
                                    color: event.target
                                      .value as PrintSettings["color"],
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
                                    sides: event.target
                                      .value as PrintSettings["sides"],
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
                                    paperSize: event.target
                                      .value as PrintSettings["paperSize"],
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
                                    orientation: event.target
                                      .value as PrintSettings["orientation"],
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
                                    pageRange: event.target
                                      .value as PrintSettings["pageRange"],
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-normal text-gray-700"
                              >
                                <option>All pages</option>
                                <option>Custom pages</option>
                              </select>

                              {item.settings.pageRange ===
                                "Custom pages" && (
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
                                    quality: event.target
                                      .value as PrintSettings["quality"],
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
                                    binding: event.target
                                      .value as PrintSettings["binding"],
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

                {/* Total estimate */}
                <div className="mt-5 flex items-center justify-between rounded-xl bg-orange-50 p-4">
                  <div>
                    <p className="text-xs text-gray-500">
                      Estimated total MRP
                    </p>
                    <p className="mt-1 text-xl font-bold text-[#142B4A]">
                      ₹{totalAmount.toFixed(2)}
                    </p>
                  </div>

                  <span className="text-xs text-gray-500">
                    {documents.length}{" "}
                    {documents.length === 1 ? "document" : "documents"}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={documents.length === 0}
                  onClick={openSummary}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#142B4A] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#1d3d66] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Review order summary
                  <ArrowUpRight size={18} />
                </button>

                <p className="mt-3 text-center text-xs text-gray-400">
                  Each document can have its own printing settings.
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
                title: "Choose a shop",
                description:
                  "Select your preferred printing shop before uploading.",
                icon: Printer,
              },
              {
                number: "02",
                title: "Upload",
                description:
                  "Choose your documents and configure your print settings.",
                icon: UploadCloud,
              },
              {
                number: "03",
                title: "Collect",
                description:
                  "Review your order and collect using your OTP.",
                icon: CheckCircle2,
              },
            ].map((item) => {
              const Icon = item.icon;
              const isUploadStep = item.number === "02";
              const isShopStep = item.number === "01";
              const isCollectStep = item.number === "03";

              return (
                <button
                  key={item.number}
                  type="button"
                  onClick={() => {
                    setShowShopMenu(false);

                    if (isUploadStep) {
                      goToUpload();
                      setHighlightUpload(true);
                      window.setTimeout(
                        () => setHighlightUpload(false),
                        1500
                      );
                    } else if (isShopStep) {
                      document
                        .getElementById("shop-section")
                        ?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                      setHighlightShop(true);
                      window.setTimeout(
                        () => setHighlightShop(false),
                        1500
                      );
                    } else if (isCollectStep) {
                      goToOrders();
                      setHighlightOrders(true);
                      window.setTimeout(
                        () => setHighlightOrders(false),
                        1500
                      );
                    }
                  }}
                  className="group w-full cursor-pointer rounded-2xl border border-gray-100 bg-white p-5 text-left transition-all duration-300 hover:-translate-y-1 hover:scale-[1.02] hover:border-orange-200 hover:shadow-lg sm:p-7"
                >
                  <div className="mb-5 flex items-center justify-between">
                    <div className="rounded-xl bg-orange-50 p-3 text-[#F28C28]">
                      <Icon size={24} />
                    </div>

                    <span className="text-2xl font-bold text-black">
                      {item.number}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold">
                    {item.title}
                  </h3>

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
          className={`scroll-mt-28 rounded-3xl transition-all duration-300 ${
            highlightOrders
              ? "ring-4 ring-[#F28C28] ring-offset-4"
              : ""
          }`}
        >
          <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-[#F28C28]">
                Your activity
              </p>

              <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                Recent Orders
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                Track your orders and collection details.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {authStatus === "authenticated" && (
                <button
                  type="button"
                  onClick={() =>
                    setOrdersRefreshToken((value) => value + 1)
                  }
                  disabled={isLoadingOrders}
                  className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-600 transition hover:border-orange-200 hover:text-[#F28C28] disabled:opacity-50"
                >
                  <RefreshCw
                    size={16}
                    className={
                      isLoadingOrders ? "animate-spin" : ""
                    }
                  />
                  Refresh
                </button>
              )}

              {filteredOrders.length > 3 && (
                <button
                  type="button"
                  onClick={() =>
                    setShowAllOrders((previous) => !previous)
                  }
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#F28C28] transition hover:gap-3"
                >
                  {showAllOrders ? "Show recent" : "View All History"}

                  <ChevronRight
                    size={18}
                    className={`transition-transform ${
                      showAllOrders ? "rotate-90" : ""
                    }`}
                  />
                </button>
              )}
            </div>
          </div>

          {authStatus === "authenticated" && orders.length > 0 && (
            <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-gray-200 px-3 focus-within:border-orange-300">
                <Search size={16} className="shrink-0 text-gray-400" />
                <input
                  type="search"
                  value={ordersSearch}
                  onChange={(event) => {
                    setOrdersSearch(event.target.value);
                    setShowAllOrders(true);
                  }}
                  placeholder="Search order ID or document"
                  aria-label="Search order ID or document name"
                  className="h-10 min-w-0 w-full bg-transparent text-sm outline-none"
                />
              </label>
              <div role="group" aria-label="Filter recent orders" className="grid grid-cols-2 gap-1 rounded-xl bg-gray-50 p-1 min-[420px]:grid-cols-4">
                {([
                  ["all", "All"],
                  ["active", "Active"],
                  ["completed", "Completed"],
                  ["rejected", "Rejected"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={ordersFilter === value}
                    onClick={() => {
                      setOrdersFilter(value);
                      setShowAllOrders(true);
                    }}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      ordersFilter === value
                        ? "bg-[#142B4A] text-white shadow-sm"
                        : "text-gray-500 hover:bg-white hover:text-[#142B4A]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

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
                Your printing history and collection OTPs are securely
                linked to your Google account.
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
                Your orders will appear here after you place your first
                print order.
              </p>

              <button
                type="button"
                onClick={goToUpload}
                className="mt-5 rounded-xl bg-[#F28C28] px-6 py-3 text-sm font-semibold text-white transition hover:bg-orange-600"
              >
                Upload a document
              </button>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-gray-100 bg-white px-5 py-10 text-center">
              <Search size={22} className="mx-auto text-gray-300" />
              <h3 className="mt-3 text-sm font-bold text-[#142B4A]">No matching orders</h3>
              <p className="mt-1 text-sm text-gray-500">Try a different search or filter.</p>
            </div>
          ) : (
            <div className="space-y-3">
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
                    key={order.rawId}
                    className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition hover:border-orange-200 sm:p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[#142B4A] sm:text-base">
                            Order #{order.id}
                          </h3>
                          <p className="mt-1 text-xs text-gray-500">
                            {order.documentCount} {order.documentCount === 1 ? "document" : "documents"}
                            <span className="mx-1.5 text-gray-300">·</span>
                            {formatFileTypes(order.mimeTypes)}
                          </p>
                      </div>
                      <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses}`}
                      >
                          {order.status === "Completed" ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}
                        {order.status}
                      </span>
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-gray-100 pt-3 sm:grid-cols-5">
                        {([
                          ["Printing shop", order.shop],
                          ["Total pages", String(order.pages)],
                          ["Copies", String(order.copies)],
                          ["Total amount", `₹${order.amount.toFixed(2)}`],
                          ["Order date", formatUtcDateTime(order.createdAt)],
                        ] as const).map(([label, value]) => (
                          <div key={label} className="min-w-0">
                            <dt className="text-xs text-gray-500">{label}</dt>
                            <dd className="mt-0.5 truncate text-xs font-semibold text-gray-700" title={value}>
                              {value}
                            </dd>
                          </div>
                        ))}
                    </dl>

                    <div className="mt-3 flex flex-col gap-3 rounded-xl bg-gray-50 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                        {order.status === "Pending" && (
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-orange-700">
                              Awaiting shop processing
                            </p>
                            {canShowOtp ? (
                              <p className="mt-0.5 text-xs text-gray-500">
                                Show this OTP at the printing shop.
                              </p>
                            ) : (
                              <p className="mt-0.5 text-xs text-gray-500">
                                Collection OTP is not available for this order.
                              </p>
                            )}
                          </div>
                        )}

                        {order.status === "Pending" && canShowOtp && (
                          <div className="flex items-center gap-2 self-start sm:self-auto">
                            <span className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-mono text-lg font-bold tracking-[0.2em] text-[#142B4A]">
                              {order.otp}
                            </span>
                            <button
                              type="button"
                              onClick={() => void copyOrderOtp(order)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-semibold text-gray-600 hover:border-orange-200 hover:text-orange-700"
                              aria-label={`Copy collection OTP for order ${order.id}`}
                            >
                              {copiedOtpOrderId === order.rawId ? <CheckCircle2 size={14} /> : <Copy size={14} />}
                              {copiedOtpOrderId === order.rawId ? "Copied" : "Copy OTP"}
                            </button>
                          </div>
                        )}

                        {order.status === "Completed" && (
                          <p className="flex items-center gap-2 text-xs font-medium text-green-700">
                            <CheckCircle2 size={15} />
                            Completed{order.completedAt
                              ? ` on ${formatUtcDateTime(order.completedAt)}`
                              : ""}
                          </p>
                        )}

                        {order.status === "Rejected" && (
                          <details className="min-w-0 text-xs">
                            <summary className="cursor-pointer font-semibold text-red-700">
                              View rejection reason
                            </summary>
                            <p className="mt-1 break-words text-gray-600">
                              {order.rejectionReason || "No rejection reason was provided."}
                              {order.rejectedAt && (
                                <span className="mt-1 block text-gray-400">
                                  {formatUtcDateTime(order.rejectedAt)}
                                </span>
                              )}
                            </p>
                          </details>
                        )}

                        {order.status === "Expired" && (
                          <p className="text-xs text-gray-500">
                            Expired{order.expiresAt
                              ? ` on ${formatUtcDateTime(order.expiresAt)}`
                              : ""}.
                          </p>
                        )}

                        <button
                          type="button"
                          onClick={() => void viewOrderDetails(order.rawId)}
                          disabled={detailLoading}
                          className="shrink-0 self-start text-xs font-semibold text-[#F28C28] hover:underline disabled:opacity-50 sm:self-auto"
                        >
                          {detailLoading ? "Loading..." : "View Details"}
                        </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {showAllOrders && ordersFilter === "all" && !ordersSearch && orders.length > 0 && (
            <div className="mt-4 text-center text-xs text-gray-500">
              Showing all your order history.
            </div>
          )}
        </section>

        {/* ORDER DETAILS MODAL */}
        {detailOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-3 sm:p-5">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="student-order-details-title"
              className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="student-order-details-title" className="text-lg font-bold text-[#142B4A]">
                    Order details
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    {formatOrderId(String(detailOrder.order.id))} · {String(detailOrder.order.shop_name)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDetailOrder(null);
                  }}
                  className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"
                  aria-label="Close order details"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {detailOrder.documents.length === 0 ? (
                  <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">
                    No document details are available for this order.
                  </p>
                ) : detailOrder.documents.map((document) => {
                  const settings = parsePrintSettings(document.settings_json);
                  return (
                    <article
                      key={String(document.id)}
                      className="rounded-xl border border-gray-200 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="break-all text-sm font-semibold text-gray-900">
                            {String(document.file_name || "Document")}
                          </h3>
                          <p className="mt-1 text-xs text-gray-500">
                            {formatFileTypes(String(document.mime_type || ""))} · {String(document.pages || 0)} pages · {String(document.dimensions || "Size unavailable")}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-bold text-[#142B4A]">
                          ₹{Number(document.price || 0).toFixed(2)}
                        </p>
                      </div>

                      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-gray-100 pt-3 sm:grid-cols-3">
                        {([
                          ["Copies", settings?.copies],
                          ["Colour mode", settings?.color],
                          ["Paper size", settings?.paperSize],
                          ["Orientation", settings?.orientation],
                          ["Sides", settings?.sides],
                          ["Binding", settings?.binding],
                          ["Print quality", settings?.quality],
                          ["Page range", settings?.pageRange === "Custom pages"
                            ? settings.customPageRange
                            : settings?.pageRange],
                        ] as const).map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-xs text-gray-500">{label}</dt>
                            <dd className="mt-0.5 text-xs font-medium text-gray-700">
                              {value === undefined || value === null || value === ""
                                ? "Not specified"
                                : String(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </article>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center justify-between rounded-xl bg-[#F8FAFC] px-4 py-3">
                <span className="text-sm font-semibold text-gray-600">Order total</span>
                <span className="text-base font-bold text-[#142B4A]">
                  ₹{Number(detailOrder.order.total_amount || 0).toFixed(2)}
                </span>
              </div>
            </section>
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
                Print Anytime. Collect Instantly. Simple, reliable
                printing for students and busy teams.
              </p>
            </div>

            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">
                Learn more
              </h2>

              <nav className="mt-3 flex flex-col items-start gap-2 text-sm text-gray-500">
                <Link
                  className="hover:text-[#F28C28]"
                  href="/about"
                >
                  About PrintMitra
                </Link>

                <Link
                  className="hover:text-[#F28C28]"
                  href="/how-it-works"
                >
                  How it works
                </Link>

                <Link
                  className="hover:text-[#F28C28]"
                  href="/privacy"
                >
                  Privacy policy
                </Link>

                <Link
                  className="hover:text-[#F28C28]"
                  href="/terms"
                >
                  Terms &amp; conditions
                </Link>
              </nav>
            </div>

            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">
                Need help?
              </h2>

              <nav className="mt-3 flex flex-col items-start gap-2 text-sm text-gray-500">
                <Link
                  className="hover:text-[#F28C28]"
                  href="/help"
                >
                  Help center
                </Link>

                <Link
                  className="hover:text-[#F28C28]"
                  href="/contact"
                >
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
                  <button
                    type="button"
                    onClick={() =>
                      setComplaintOpen((open) => !open)
                    }
                    className="text-sm font-semibold text-[#F28C28] hover:underline"
                  >
                    Report an order problem
                  </button>

                  {complaintOpen && (
                    <div className="mt-3 w-full max-w-sm space-y-2">
                      <input
                        value={studentComplaint.subject}
                        onChange={(event) =>
                          setStudentComplaint({
                            ...studentComplaint,
                            subject: event.target.value,
                          })
                        }
                        placeholder="Complaint subject"
                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                      />

                      <input
                        value={studentComplaint.order_id}
                        onChange={(event) =>
                          setStudentComplaint({
                            ...studentComplaint,
                            order_id: event.target.value,
                          })
                        }
                        placeholder="Order ID (optional)"
                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                      />

                      <textarea
                        value={studentComplaint.description}
                        onChange={(event) =>
                          setStudentComplaint({
                            ...studentComplaint,
                            description: event.target.value,
                          })
                        }
                        placeholder="Describe the problem"
                        rows={3}
                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                      />

                      <button
                        type="button"
                        onClick={() =>
                          void submitStudentComplaint()
                        }
                        className="rounded-lg bg-[#142B4A] px-3 py-2 text-xs font-semibold text-white"
                      >
                        Submit complaint
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">
                Portals
              </h2>

              <nav className="mt-3 flex flex-col items-start gap-2 text-sm text-gray-500">
                <Link
                  className="hover:text-[#F28C28]"
                  href="/shopkeeper/login"
                >
                  Shopkeeper login
                </Link>

                <Link
                  className="hover:text-[#F28C28]"
                  href="/admin/login"
                >
                  Admin login
                </Link>
              </nav>
            </div>

            <div className="sm:col-span-2 xl:col-span-4">
              <h2 className="text-sm font-bold text-[#142B4A]">
                Follow us
              </h2>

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