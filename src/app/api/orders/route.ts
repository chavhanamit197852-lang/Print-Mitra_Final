
import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "crypto";
import { auth } from "@/auth";
import { getDatabase } from "@/lib/db";

type IncomingDocument = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pages: number;
  dimensions?: string;
  price: number;
  settings?: unknown;
};

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

const MAX_FILE_SIZE = 15 * 1024 * 1024;

export async function GET() {
  return NextResponse.json(
    { error: "Use the authenticated order-history endpoint." },
    { status: 405 }
  );
}

export async function POST(request: NextRequest) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Please sign in before placing an order." },
      { status: 401 }
    );
  }

  let body: {
    shop?: unknown;
    totalAmount?: unknown;
    documents?: unknown;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }

  const shop =
    typeof body.shop === "string" ? body.shop.trim() : "";

  const totalAmount = Number(body.totalAmount);
  const documents = body.documents as IncomingDocument[];

  if (!shop || shop.length > 160) {
    return NextResponse.json(
      { error: "Please select a valid printing shop." },
      { status: 400 }
    );
  }

  if (
    !Number.isFinite(totalAmount) ||
    totalAmount < 0 ||
    !Array.isArray(documents) ||
    documents.length === 0 ||
    documents.length > 30
  ) {
    return NextResponse.json(
      { error: "Invalid order details." },
      { status: 400 }
    );
  }

  for (const doc of documents) {
    if (
      !doc ||
      typeof doc.fileName !== "string" ||
      !doc.fileName.trim() ||
      doc.fileName.length > 255 ||
      !ALLOWED_TYPES.has(doc.mimeType) ||
      !Number.isInteger(doc.sizeBytes) ||
      doc.sizeBytes <= 0 ||
      doc.sizeBytes > MAX_FILE_SIZE ||
      !Number.isInteger(doc.pages) ||
      doc.pages < 1 ||
      !Number.isFinite(Number(doc.price)) ||
      Number(doc.price) < 0
    ) {
      return NextResponse.json(
        { error: "One or more documents have invalid details." },
        { status: 400 }
      );
    }
  }

  const database = await getDatabase();
  const connection = await database.getConnection();

  try {
    await connection.beginTransaction();

    const otp = randomInt(0, 10000).toString().padStart(4, "0");

    const [orderResult] = await connection.execute(
      `INSERT INTO print_orders
        (user_id, shop_name, otp, total_amount, status, expires_at)
       VALUES (?, ?, ?, ?, 'Pending', DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
      [session.user.id, shop, otp, totalAmount]
    );

    const orderId = (
      orderResult as { insertId: number | string }
    ).insertId;

    for (const doc of documents) {
      await connection.execute(
        `INSERT INTO print_documents
          (order_id, file_name, mime_type, size_bytes, pages,
           dimensions, price, settings_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          doc.fileName.trim(),
          doc.mimeType,
          doc.sizeBytes,
          doc.pages,
          typeof doc.dimensions === "string"
            ? doc.dimensions.slice(0, 100)
            : null,
          Number(doc.price),
          JSON.stringify(doc.settings ?? {}),
        ]
      );
    }

    const [dateRows] = await connection.execute(
      `SELECT expires_at
       FROM print_orders
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
      [orderId, session.user.id]
    );

    const dates = dateRows as Array<{ expires_at: Date | string }>;

    await connection.commit();

    return NextResponse.json(
      {
        orderId: String(orderId),
        expiresAt: dates[0]?.expires_at ?? null,
        otp,
      },
      { status: 201 }
    );
  } catch (error) {
    await connection.rollback();
    console.error("Order creation failed:", error);

    return NextResponse.json(
      { error: "Could not create your order. Please try again." },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}
