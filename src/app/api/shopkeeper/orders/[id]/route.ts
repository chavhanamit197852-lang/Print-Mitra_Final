import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";
import type { RowDataPacket } from "mysql2";

type OrderRow = RowDataPacket & {
  id: number | string;
  user_id: number | string | null;
  student_name: string | null;
  otp: string;
  total_amount: number | string;
  status: "Pending" | "Completed" | "Rejected" | "Expired";
  expires_at: Date | string;
  created_at: Date | string;
  completed_at: Date | string | null;
  rejected_at: Date | string | null;
  rejection_reason: string | null;
};

type DocumentRow = RowDataPacket & {
  id: number | string;
  file_name: string;
  mime_type: string;
  size_bytes: number | string;
  pages: number | string;
  dimensions: string;
  price: number | string;
  settings_json: unknown;
  created_at: Date | string;
};

function parseSettings(value: unknown): unknown {
  return typeof value === "string" ? JSON.parse(value) : value;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const shopkeeper = await getShopkeeperSession();
    if (!shopkeeper) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }

    const database = getDatabase();
    await database.execute(
      `UPDATE print_orders
       SET status = 'Expired'
       WHERE id = ? AND shop_id = ? AND status = 'Pending' AND expires_at <= UTC_TIMESTAMP()`,
      [id, shopkeeper.shopId]
    );

    const [orders] = await database.execute<OrderRow[]>(
      `SELECT o.id, o.user_id, u.name AS student_name,
              o.otp, o.total_amount, o.status, o.expires_at, o.created_at,
              o.completed_at, o.rejected_at, o.rejection_reason
       FROM print_orders o
       LEFT JOIN users u ON u.id = o.user_id
       WHERE o.id = ? AND o.shop_id = ?
       LIMIT 1`,
      [id, shopkeeper.shopId]
    );

    if (!orders.length) {
      return NextResponse.json({ error: "Order not found for your shop." }, { status: 404 });
    }

    const [documents] = await database.execute<DocumentRow[]>(
      `SELECT id, file_name, mime_type, size_bytes, pages, dimensions, price,
              settings_json, created_at
       FROM print_documents
       WHERE order_id = ?
       ORDER BY id`,
      [id]
    );

    return NextResponse.json({
      order: {
        id: orders[0].id,
        otp: orders[0].otp,
        student_name: orders[0].student_name,
        total_amount: orders[0].total_amount,
        status: orders[0].status,
        expires_at: orders[0].expires_at,
        created_at: orders[0].created_at,
        completed_at: orders[0].completed_at,
        rejected_at: orders[0].rejected_at,
        rejection_reason: orders[0].rejection_reason,
      },
      documents: documents.map((document) => ({
        ...document,
        settings: parseSettings(document.settings_json),
      })),
    });
  } catch (error) {
    console.error("Shopkeeper order details failed:", error);
    return NextResponse.json({ error: "Could not load order details." }, { status: 500 });
  }
}

export async function PATCH() {
  const shopkeeper = await getShopkeeperSession();
  if (!shopkeeper) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  return NextResponse.json(
    { error: "Document downloads cannot complete an order. Printer confirmation is required." },
    { status: 409 }
  );
}
