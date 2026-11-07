import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";
import type { RowDataPacket } from "mysql2";

export async function GET() {
  const session = await getShopkeeperSession();
  if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const [rows] = await getDatabase().execute<RowDataPacket[]>(
    "SELECT id, name, address, image_url, is_active, is_open FROM shops WHERE id = ? LIMIT 1",
    [session.shopId]
  );
  return NextResponse.json({ shop: rows[0] || null });
}

export async function PATCH(request: Request) {
  const session = await getShopkeeperSession();
  if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const body = await request.json();
  if (typeof body?.is_open !== "boolean") {
    return NextResponse.json({ error: "Choose whether the shop is open or closed." }, { status: 400 });
  }
  await getDatabase().execute(
    "UPDATE shops SET is_open = ? WHERE id = ?",
    [body.is_open ? 1 : 0, session.shopId]
  );
  return NextResponse.json({ success: true, isOpen: body.is_open });
}
