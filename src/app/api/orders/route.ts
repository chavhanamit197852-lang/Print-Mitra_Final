
import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { auth } from "@/auth";
import { getDatabase } from "@/lib/db";
import { getMaxDocumentsPerOrder, getMaxUploadSizeBytes } from "@/lib/document-validation";
import { createNotificationSafely } from "@/lib/notifications";
import type { ResultSetHeader, RowDataPacket } from "mysql2";

type ShopRow = RowDataPacket & {
  id: number | string;
  name: string;
};

type PricingRow = RowDataPacket & {
  black_white_price: number | string;
  colour_price: number | string;
  a4_black_white_price: number | string;
  a4_colour_price: number | string;
  a3_black_white_price: number | string;
  a3_colour_price: number | string;
  premium_fee: number | string;
  spiral_binding_fee: number | string;
  stapling_fee: number | string;
  a3_multiplier: number | string;
  double_sided_multiplier: number | string;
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

type IncomingDocument = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pages: number;
  dimensions: string;
  settings: PrintSettings;
  storageId?: string;
};

type OrderRequest = {
  shop: string;
  documents: IncomingDocument[];
};

type StoredDocumentRow = RowDataPacket & {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number | string;
};

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
]);

const MAX_TOTAL_UPLOAD_SIZE = getMaxUploadSizeBytes();
const MAX_DOCUMENTS = getMaxDocumentsPerOrder();
const MAX_COPIES = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validSettings(value: unknown): value is PrintSettings {
  if (!isRecord(value)) return false;

  return (
    ["Black & White", "Colour"].includes(String(value.color)) &&
    ["Single", "Double-sided"].includes(String(value.sides)) &&
    ["A4", "A3", "Letter"].includes(String(value.paperSize)) &&
    ["Portrait", "Landscape"].includes(String(value.orientation)) &&
    Number.isInteger(value.copies) &&
    Number(value.copies) >= 1 &&
    Number(value.copies) <= MAX_COPIES &&
    ["All pages", "Custom pages"].includes(String(value.pageRange)) &&
    typeof value.customPageRange === "string" &&
    value.customPageRange.length <= 200 &&
    ["Standard", "Premium"].includes(String(value.quality)) &&
    ["None", "Spiral", "Stapling"].includes(String(value.binding))
  );
}

function getSelectedPageCount(
  settings: PrintSettings,
  totalPages: number
): number | null {
  if (settings.pageRange === "All pages") {
    return totalPages;
  }

  const input = settings.customPageRange.trim();

  if (!input || input.length > 200) return null;

  const selected = new Set<number>();

  for (const part of input.split(",")) {
    const segment = part.trim();

    const rangeMatch = segment.match(/^(\d+)\s*-\s*(\d+)$/);
    const singleMatch = segment.match(/^(\d+)$/);

    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);

      if (
        start < 1 ||
        end < start ||
        end > totalPages ||
        end - start > 500
      ) {
        return null;
      }

      for (let page = start; page <= end; page++) {
        selected.add(page);
      }
    } else if (singleMatch) {
      const page = Number(singleMatch[1]);

      if (page < 1 || page > totalPages) return null;

      selected.add(page);
    } else {
      return null;
    }

    if (selected.size > totalPages) return null;
  }

  return selected.size > 0 ? selected.size : null;
}

function calculateDocumentPrice(
  document: IncomingDocument,
  pricing: PricingRow
): number {
  const settings = document.settings;

  const pages = getSelectedPageCount(
    settings,
    document.pages
  );

  if (!pages) {
    throw new Error(
      `Invalid page range for ${document.fileName}.`
    );
  }

  const baseRate = settings.paperSize === "A3"
    ? (settings.color === "Colour" ? Number(pricing.a3_colour_price) : Number(pricing.a3_black_white_price))
    : (settings.color === "Colour" ? Number(pricing.a4_colour_price) : Number(pricing.a4_black_white_price));

  const paperMultiplier = 1;

  const sidesMultiplier =
    settings.sides === "Double-sided"
      ? Number(pricing.double_sided_multiplier)
      : 1;

  const premiumFee =
    settings.quality === "Premium"
      ? Number(pricing.premium_fee)
      : 0;

  const bindingFee =
    settings.binding === "Spiral"
      ? Number(pricing.spiral_binding_fee)
      : settings.binding === "Stapling"
        ? Number(pricing.stapling_fee)
        : 0;

  const pageCost =
    pages *
    settings.copies *
    baseRate *
    paperMultiplier *
    sidesMultiplier;

  const total = pageCost + premiumFee + bindingFee;

  if (!Number.isFinite(total) || total < 0) {
    throw new Error("Invalid calculated document price.");
  }

  return Math.round((total + Number.EPSILON) * 100) / 100;
}

export async function POST(request: NextRequest) {
  let connection;

  try {
    // 1. Authenticate the student.
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Please sign in before placing an order." },
        { status: 401 }
      );
    }

    // 2. Validate the incoming request.
    const body: unknown = await request.json();

    if (!isRecord(body)) {
      return NextResponse.json(
        { error: "Invalid order request." },
        { status: 400 }
      );
    }

    const shopName =
      typeof body.shop === "string" ? body.shop.trim() : "";

    const documents = body.documents;

    if (!shopName || shopName.length > 160) {
      return NextResponse.json(
        { error: "Please select a valid printing shop." },
        { status: 400 }
      );
    }
      // DEBUG: Check how many documents the API receives
console.log(
  "API document count:",
  Array.isArray(documents) ? documents.length : "Not an array"
);

console.log("API maximum allowed:", MAX_DOCUMENTS);
    if (
      !Array.isArray(documents) ||
      documents.length === 0 ||
      documents.length > MAX_DOCUMENTS
    ) {
      return NextResponse.json(
        { error: `Select between 1 and ${MAX_DOCUMENTS} documents.` },
        { status: 400 }
      );
    }

    // Never trust totalAmount or price sent by the browser.
    const orderRequest: OrderRequest = {
      shop: shopName,
      documents: documents as IncomingDocument[],
    };

    let totalAmount = 0;
    let requestedTotalBytes = 0;

    for (const document of orderRequest.documents) {
      if (!isRecord(document)) {
        return NextResponse.json(
          { error: "Invalid document information." },
          { status: 400 }
        );
      }

      if (
        typeof document.fileName !== "string" ||
        !document.fileName.trim() ||
        document.fileName.length > 255 ||
        typeof document.mimeType !== "string" ||
        !ALLOWED_MIME_TYPES.has(document.mimeType) ||
        !Number.isInteger(document.sizeBytes) ||
        Number(document.sizeBytes) < 1 ||
        Number(document.sizeBytes) > MAX_TOTAL_UPLOAD_SIZE ||
        !Number.isInteger(document.pages) ||
        Number(document.pages) < 1 ||
        Number(document.pages) > 10000 ||
        typeof document.dimensions !== "string" ||
        !document.dimensions.trim() ||
        document.dimensions.length > 100 ||
        (document.storageId !== undefined &&
          (typeof document.storageId !== "string" ||
            !/^[0-9a-f-]{36}$/i.test(document.storageId))) ||
        !validSettings(document.settings)
      ) {
        return NextResponse.json(
          { error: "One or more documents contain invalid information." },
          { status: 400 }
        );
      }

      requestedTotalBytes += Number(document.sizeBytes);
      if (requestedTotalBytes > MAX_TOTAL_UPLOAD_SIZE) {
        return NextResponse.json(
          { error: `All documents in one order must total no more than ${Math.floor(MAX_TOTAL_UPLOAD_SIZE / (1024 * 1024))} MB.` },
          { status: 413 }
        );
      }
    }


    // Validate custom page ranges for EVERY document before
    // opening a database transaction.
    for (const document of orderRequest.documents) {
      const selectedPages = getSelectedPageCount(
        document.settings,
        Number(document.pages)
      );

      if (selectedPages === null) {
        const range =
          document.settings.pageRange === "Custom pages"
            ? document.settings.customPageRange || "(empty)"
            : "All pages";

        return NextResponse.json(
          {
            error:
              `Invalid page range "${range}" for "${document.fileName}". ` +
              `This document has ${document.pages} pages. ` +
              `Please select pages between 1 and ${document.pages}, ` +
              `or choose All pages.`
          },
          { status: 400 }
        );
      }
    }


    // 3. Get a database connection and start a transaction.
    const database = getDatabase();
    connection = await database.getConnection();

    await connection.beginTransaction();

    // 4. Find the selected active shop.
    const [shopRows] = await connection.execute<ShopRow[]>(
      `SELECT id, name
       FROM shops
       WHERE name COLLATE utf8mb4_unicode_ci =
             ? COLLATE utf8mb4_unicode_ci
         AND is_active = 1
             AND is_open = 1
       LIMIT 1
       FOR UPDATE`,
      [shopName]
    );

    if (!shopRows.length) {
      await connection.rollback();

      return NextResponse.json(
        { error: "Selected shop is unavailable." },
        { status: 404 }
      );
    }

    const shop = shopRows[0];

    // 5. Load the selected shop's pricing.
    const [priceRows] = await connection.execute<PricingRow[]>(
      `SELECT
         black_white_price,
         colour_price,
         a4_black_white_price,
         a4_colour_price,
         a3_black_white_price,
         a3_colour_price,
         premium_fee,
         spiral_binding_fee,
         stapling_fee,
         a3_multiplier,
         double_sided_multiplier
       FROM shop_prices
       WHERE shop_id = ?
       LIMIT 1
       FOR UPDATE`,
      [shop.id]
    );

    if (!priceRows.length) {
      await connection.rollback();

      return NextResponse.json(
        { error: "Pricing has not been configured for this shop." },
        { status: 409 }
      );
    }

    const pricing = priceRows[0];
    const storageIds = orderRequest.documents
      .map((document) => document.storageId)
      .filter((storageId): storageId is string => Boolean(storageId));

    if (new Set(storageIds).size !== storageIds.length) {
      await connection.rollback();
      return NextResponse.json(
        { error: "A document cannot be attached more than once." },
        { status: 400 }
      );
    }

    const storedDocuments = new Map<string, StoredDocumentRow>();

    if (storageIds.length > 0) {
      const placeholders = storageIds.map(() => "?").join(", ");
      const [storageRows] = await connection.execute<StoredDocumentRow[]>(
        `SELECT id, original_name, mime_type, size_bytes
         FROM document_storage
         WHERE user_id = ?
           AND status = 'Uploaded'
           AND expires_at > UTC_TIMESTAMP()
           AND id IN (${placeholders})
         FOR UPDATE`,
        [session.user.id, ...storageIds]
      );

      if (storageRows.length !== storageIds.length) {
        await connection.rollback();
        return NextResponse.json(
          { error: "One or more uploaded documents are unavailable." },
          { status: 409 }
        );
      }

      for (const storedDocument of storageRows) {
        storedDocuments.set(storedDocument.id, storedDocument);
      }

      for (const document of orderRequest.documents) {
        if (!document.storageId) continue;
        const stored = storedDocuments.get(document.storageId);
        if (
          !stored ||
          stored.original_name !== document.fileName ||
          stored.mime_type !== document.mimeType ||
          Number(stored.size_bytes) !== Number(document.sizeBytes)
        ) {
          await connection.rollback();
          return NextResponse.json(
            { error: "Uploaded document details do not match the stored file. Please upload the document again." },
            { status: 409 }
          );
        }
      }

      const storedTotalBytes = orderRequest.documents.reduce((total, document) => {
        const stored = document.storageId
          ? storedDocuments.get(document.storageId)
          : undefined;
        return total + Number(stored?.size_bytes ?? document.sizeBytes);
      }, 0);

      if (storedTotalBytes > MAX_TOTAL_UPLOAD_SIZE) {
        await connection.rollback();
        return NextResponse.json(
          { error: `All documents in one order must total no more than ${Math.floor(MAX_TOTAL_UPLOAD_SIZE / (1024 * 1024))} MB.` },
          { status: 413 }
        );
      }
    }

    // 6. Calculate all document prices on the server.
    try {
      for (const document of orderRequest.documents) {
        totalAmount += calculateDocumentPrice(
          document,
          pricing
        );
      }
    } catch (pricingError) {
      await connection.rollback();

      return NextResponse.json(
        {
          error:
            pricingError instanceof Error
              ? pricingError.message
              : "Could not calculate order pricing.",
        },
        { status: 400 }
      );
    }

    totalAmount = Math.round(
      (totalAmount + Number.EPSILON) * 100
    ) / 100;

    // 7. Generate the collection OTP and 24-hour expiry.
    const otp = String(randomInt(0, 10000)).padStart(4, "0");

    const [orderResult] = await connection.execute<ResultSetHeader>(
      `INSERT INTO print_orders (
         user_id,
         shop_id,
         shop_name,
         otp,
         total_amount,
         status,
         expires_at
       )
       VALUES (?, ?, ?, ?, ?, 'Pending',
               DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))`,
      [
        session.user.id,
        shop.id,
        shop.name,
        otp,
        totalAmount,
      ]
    );

    const orderId = orderResult.insertId;

    // 8. Insert all document records.
    for (const document of orderRequest.documents) {
      const documentPrice = calculateDocumentPrice(
        document,
        pricing
      );
      const storedDocument = document.storageId
        ? storedDocuments.get(document.storageId)
        : undefined;

      await connection.execute(
        `INSERT INTO print_documents (
           order_id,
           storage_id,
           file_name,
           mime_type,
           size_bytes,
           pages,
           dimensions,
           price,
           settings_json
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)` ,
        [
          orderId,
          storedDocument?.id || null,
          storedDocument?.original_name || document.fileName.trim(),
          storedDocument?.mime_type || document.mimeType,
          storedDocument?.size_bytes || document.sizeBytes,
          document.pages,
          document.dimensions.trim(),
          documentPrice,
          JSON.stringify(document.settings),
        ]
      );
    }

    if (storageIds.length > 0) {
      const placeholders = storageIds.map(() => "?").join(", ");
      await connection.execute(
        `UPDATE document_storage
         SET status = 'Attached'
         WHERE user_id = ? AND id IN (${placeholders})`,
        [session.user.id, ...storageIds]
      );
    }

    // 9. Commit the complete order.
    await connection.commit();
    await createNotificationSafely({
      userId: session.user.id,
      orderId,
      type: "order_created",
      title: "Print order placed",
      message: `Your order for ${shop.name} is ready. Share OTP ${otp} at the shop when you collect it.`,
    });

    return NextResponse.json(
      {
        success: true,
        orderId: String(orderId),
        otp,
        shop: shop.name,
        totalAmount,
        expiresAt: new Date(
          Date.now() + 24 * 60 * 60 * 1000
        ).toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Order rollback failed:", rollbackError);
      }
    }

    console.error("Order creation failed:", error);

    return NextResponse.json(
      { error: "Could not create your print order. Please try again." },
      { status: 500 }
    );
  } finally {
    connection?.release();
  }
}
