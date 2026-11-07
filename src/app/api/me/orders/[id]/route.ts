import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getDatabase } from "@/lib/db";
import type { RowDataPacket } from "mysql2";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await context.params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid order." }, { status: 400 });
  const database = getDatabase();
  const [orders] = await database.execute<RowDataPacket[]>(
    `SELECT id, shop_name, total_amount, status, otp, expires_at, created_at,
            rejected_at, rejection_reason, completed_at
     FROM print_orders WHERE id = ? AND user_id = ? LIMIT 1`,
    [id, session.user.id]
  );
  if (!orders.length) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  const [documents] = await database.execute<RowDataPacket[]>(
    `SELECT id, file_name, mime_type, size_bytes, pages, dimensions, price, settings_json, created_at
     FROM print_documents WHERE order_id = ? ORDER BY id`,
    [id]
  );
  return NextResponse.json({ order: orders[0], documents });
}
