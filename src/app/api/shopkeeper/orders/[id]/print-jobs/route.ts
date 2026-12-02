import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { calculateDocumentHash, readPrivateDocument } from "@/lib/document-storage";
import { getDatabase } from "@/lib/db";
import { hasValidFileSignature, isAllowedDocumentType } from "@/lib/document-validation";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";
import {
  getPrinterConnection,
  type PrinterDocumentSettings,
} from "@/lib/printing/printer-service";

type OrderRow = RowDataPacket & {
  id: number | string;
  user_id: number | string;
  status: string;
  is_expired: number | boolean;
};

type DocumentRow = RowDataPacket & {
  id: number | string;
  storage_id: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number | string;
  pages: number | string;
  settings_json: unknown;
  storage_key: string | null;
  storage_name: string | null;
  storage_mime_type: string | null;
  storage_size_bytes: number | string | null;
  sha256: string | null;
  storage_status: string | null;
};

type PrintJobRow = RowDataPacket & {
  id: string;
  order_id: number | string;
  status: string;
  progress_percent: number | null;
  status_message: string | null;
  failure_reason: string | null;
  printer_job_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  completed_at: Date | string | null;
};

type PrintJobItemRow = RowDataPacket & {
  id: number | string;
  document_id: number | string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number | string;
  requested_copies: number;
  settings_json: unknown;
  status: string;
  failure_reason: string | null;
};

type PreparedPrintJob = {
  id: string;
  order_id: number | string;
  status: string;
  progress_percent: number | null;
  status_message: string | null;
  failure_reason: string | null;
  printer_job_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  completed_at: Date | string | null;
  items: Array<{
    id: number | string;
    document_id: number | string | null;
    file_name: string;
    mime_type: string;
    size_bytes: number | string;
    requested_copies: number;
    settings: PrinterDocumentSettings;
    status: string;
    failure_reason: string | null;
  }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSettings(value: unknown): PrinterDocumentSettings | null {
  let settings = value;
  if (typeof settings === "string") {
    try {
      settings = JSON.parse(settings);
    } catch {
      return null;
    }
  }
  if (!isRecord(settings)) return null;
  const { color, sides, paperSize, orientation, copies, pageRange, customPageRange, quality, binding } = settings;

  if (
    (color !== "Black & White" && color !== "Colour") ||
    (sides !== "Single" && sides !== "Double-sided") ||
    (paperSize !== "A4" && paperSize !== "A3" && paperSize !== "Letter") ||
    (orientation !== "Portrait" && orientation !== "Landscape") ||
    typeof copies !== "number" ||
    !Number.isInteger(copies) ||
    copies < 1 ||
    copies > 100 ||
    (pageRange !== "All pages" && pageRange !== "Custom pages") ||
    typeof customPageRange !== "string" ||
    customPageRange.length > 200 ||
    (quality !== "Standard" && quality !== "Premium") ||
    (binding !== "None" && binding !== "Spiral" && binding !== "Stapling")
  ) {
    return null;
  }

  return { color, sides, paperSize, orientation, copies, pageRange, customPageRange, quality, binding };
}

async function loadPrintJob(
  connection: PoolConnection,
  jobId: string,
  shopId: string
): Promise<PreparedPrintJob | null> {
  const [jobRows] = await connection.execute<PrintJobRow[]>(
    `SELECT id, order_id, status, progress_percent, status_message,
            failure_reason, printer_job_id, created_at, updated_at, completed_at
     FROM print_jobs
     WHERE id = ? AND shop_id = ?
     LIMIT 1`,
    [jobId, shopId]
  );
  if (!jobRows.length) return null;

  const [itemRows] = await connection.execute<PrintJobItemRow[]>(
    `SELECT id, document_id, file_name, mime_type, size_bytes,
            requested_copies, settings_json, status, failure_reason
     FROM print_job_items
     WHERE print_job_id = ?
     ORDER BY id`,
    [jobId]
  );

  const items = itemRows.map((item) => {
    const settings = parseSettings(item.settings_json);
    if (!settings) throw new Error(`Saved print settings are invalid for ${item.file_name}.`);
    return {
      id: item.id,
      document_id: item.document_id,
      file_name: item.file_name,
      mime_type: item.mime_type,
      size_bytes: item.size_bytes,
      requested_copies: Number(item.requested_copies),
      settings,
      status: item.status,
      failure_reason: item.failure_reason,
    };
  });

  return { ...jobRows[0], items };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let connection: PoolConnection | undefined;
  try {
    const shopkeeper = await getShopkeeperSession();
    if (!shopkeeper) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }

    connection = await getDatabase().getConnection();
    const [orderRows] = await connection.execute<OrderRow[]>(
      "SELECT id FROM print_orders WHERE id = ? AND shop_id = ? LIMIT 1",
      [id, shopkeeper.shopId]
    );
    if (!orderRows.length) {
      return NextResponse.json({ error: "Order not found for your shop." }, { status: 404 });
    }

    const [jobs] = await connection.execute<PrintJobRow[]>(
      `SELECT id, order_id, status, progress_percent, status_message,
              failure_reason, printer_job_id, created_at, updated_at, completed_at
       FROM print_jobs
       WHERE order_id = ? AND shop_id = ?
       ORDER BY created_at DESC
       LIMIT 5`,
      [id, shopkeeper.shopId]
    );

    const printJobs: PreparedPrintJob[] = [];
    for (const job of jobs) {
      const [items] = await connection.execute<PrintJobItemRow[]>(
        `SELECT id, document_id, file_name, mime_type, size_bytes,
                requested_copies, settings_json, status, failure_reason
         FROM print_job_items
         WHERE print_job_id = ?
         ORDER BY id`,
        [job.id]
      );
      printJobs.push({
        ...job,
        items: items.map((item) => {
          const settings = parseSettings(item.settings_json);
          if (!settings) throw new Error(`Saved print settings are invalid for ${item.file_name}.`);
          return {
            id: item.id,
            document_id: item.document_id,
            file_name: item.file_name,
            mime_type: item.mime_type,
            size_bytes: item.size_bytes,
            requested_copies: Number(item.requested_copies),
            settings,
            status: item.status,
            failure_reason: item.failure_reason,
          };
        }),
      });
    }

    connection.release();
    connection = undefined;
    const printer = await getPrinterConnection(shopkeeper.shopId);
    return NextResponse.json({ printJobs, printer });
  } catch (error) {
    console.error("Shopkeeper print jobs load failed:", error);
    return NextResponse.json({ error: "Could not load print jobs." }, { status: 500 });
  } finally {
    connection?.release();
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let connection: PoolConnection | undefined;
  let transactionOpen = false;

  try {
    const shopkeeper = await getShopkeeperSession();
    if (!shopkeeper) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }

    connection = await getDatabase().getConnection();
    await connection.beginTransaction();
    transactionOpen = true;

    const [orderRows] = await connection.execute<OrderRow[]>(
      `SELECT id, user_id, status, (expires_at <= UTC_TIMESTAMP()) AS is_expired
       FROM print_orders
       WHERE id = ? AND shop_id = ?
       LIMIT 1
       FOR UPDATE`,
      [id, shopkeeper.shopId]
    );
    if (!orderRows.length) {
      await connection.rollback();
      transactionOpen = false;
      return NextResponse.json({ error: "Order not found for your shop." }, { status: 404 });
    }

    const order = orderRows[0];
    if (order.status !== "Pending" || Number(order.is_expired) === 1) {
      await connection.rollback();
      transactionOpen = false;
      return NextResponse.json(
        { error: "Only active pending orders can be prepared for printing." },
        { status: 409 }
      );
    }

    const [activeJobs] = await connection.execute<PrintJobRow[]>(
      `SELECT id
       FROM print_jobs
       WHERE order_id = ? AND shop_id = ?
         AND status IN ('Preparing', 'Queued', 'Printing')
       ORDER BY created_at DESC
       LIMIT 1`,
      [id, shopkeeper.shopId]
    );
    if (activeJobs.length) {
      const job = await loadPrintJob(connection, activeJobs[0].id, shopkeeper.shopId);
      await connection.commit();
      transactionOpen = false;
      connection.release();
      connection = undefined;
      if (!job) throw new Error("The existing print job could not be loaded.");
      return NextResponse.json({
        job,
        message: "An active print job already exists. Reusing it to prevent a duplicate.",
      });
    }

    const [documents] = await connection.execute<DocumentRow[]>(
      `SELECT pd.id, pd.storage_id, pd.file_name, pd.mime_type, pd.size_bytes,
              pd.pages, pd.settings_json,
              ds.storage_key, ds.original_name AS storage_name,
              ds.mime_type AS storage_mime_type, ds.size_bytes AS storage_size_bytes,
              ds.sha256, ds.status AS storage_status
       FROM print_documents pd
       INNER JOIN print_orders po ON po.id = pd.order_id
       LEFT JOIN document_storage ds
         ON ds.id = pd.storage_id AND ds.user_id = po.user_id
       WHERE pd.order_id = ? AND po.shop_id = ?
       ORDER BY pd.id`,
      [id, shopkeeper.shopId]
    );

    if (!documents.length) {
      await connection.rollback();
      transactionOpen = false;
      return NextResponse.json({ error: "This order has no documents to prepare." }, { status: 409 });
    }

    const documentSettings = documents.map((document) => parseSettings(document.settings_json));
    const invalidSettingsIndex = documentSettings.findIndex((settings) => settings === null);
    if (invalidSettingsIndex !== -1) {
      await connection.rollback();
      transactionOpen = false;
      return NextResponse.json(
        { error: `Saved printing settings are invalid for ${documents[invalidSettingsIndex].file_name}.` },
        { status: 409 }
      );
    }

    const jobId = randomUUID();
    await connection.execute(
      `INSERT INTO print_jobs (id, order_id, shop_id, created_by, status, status_message)
       VALUES (?, ?, ?, ?, 'Preparing', 'Validating original documents and saved settings.')`,
      [jobId, id, shopkeeper.shopId, shopkeeper.id]
    );

    for (const [index, document] of documents.entries()) {
      const settings = documentSettings[index];
      if (!settings) throw new Error("Print settings validation unexpectedly failed.");
      await connection.execute(
        `INSERT INTO print_job_items
         (print_job_id, document_id, storage_id, storage_key, file_name, mime_type,
          size_bytes, requested_copies, settings_json, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Preparing')`,
        [
          jobId,
          document.id,
          document.storage_id,
          document.storage_key,
          document.file_name,
          document.mime_type,
          document.size_bytes,
          settings.copies,
          JSON.stringify(settings),
        ]
      );
    }

    let failureReason: string | null = null;
    for (const document of documents) {
      if (
        !document.storage_id ||
        !document.storage_key ||
        !document.storage_size_bytes ||
        !document.sha256 ||
        document.storage_status !== "Attached" ||
        document.storage_name !== document.file_name ||
        document.storage_mime_type !== document.mime_type ||
        Number(document.storage_size_bytes) !== Number(document.size_bytes) ||
        !isAllowedDocumentType(document.mime_type, document.file_name)
      ) {
        failureReason = `The original file or storage reference for ${document.file_name} is unavailable or invalid.`;
        break;
      }

      try {
        const bytes = await readPrivateDocument(document.storage_key);
        if (
          bytes.length !== Number(document.storage_size_bytes) ||
          calculateDocumentHash(bytes) !== document.sha256 ||
          !hasValidFileSignature(document.mime_type, bytes)
        ) {
          failureReason = `The original file ${document.file_name} failed its integrity check.`;
          break;
        }
      } catch {
        console.error("Print job source file validation failed:", document.file_name);
        failureReason = `The original file ${document.file_name} is unavailable in private storage.`;
        break;
      }
    }

    const status = failureReason ? "Failed" : "Queued";
    await connection.execute(
      `UPDATE print_jobs
       SET status = ?, status_message = ?, failure_reason = ?,
           progress_percent = ?
       WHERE id = ? AND shop_id = ? AND status = 'Preparing'`,
      [
        status,
        failureReason || "Print job prepared. Waiting for a configured printer integration.",
        failureReason,
        failureReason ? null : 0,
        jobId,
        shopkeeper.shopId,
      ]
    );
    await connection.execute(
      `UPDATE print_job_items
       SET status = ?, failure_reason = ?
       WHERE print_job_id = ? AND status = 'Preparing'`,
      [status, failureReason, jobId]
    );

    const job = await loadPrintJob(connection, jobId, shopkeeper.shopId);
    await connection.commit();
    transactionOpen = false;
    connection.release();
    connection = undefined;
    if (!job) throw new Error("The prepared print job could not be loaded.");

    const responseStatus = failureReason ? 422 : 201;
    return NextResponse.json(
      {
        job,
        ...(failureReason
          ? { error: failureReason }
          : { message: "Print job prepared and queued. It has not been sent to or confirmed by a printer." }),
      },
      { status: responseStatus }
    );
  } catch (error) {
    if (connection && transactionOpen) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Print job preparation rollback failed:", rollbackError);
      }
    }
    console.error("Shopkeeper print job preparation failed:", error);
    return NextResponse.json({ error: "Could not prepare the print job." }, { status: 500 });
  } finally {
    connection?.release();
  }
}
