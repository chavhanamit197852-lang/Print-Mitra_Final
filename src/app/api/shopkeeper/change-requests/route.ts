import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";

export async function GET() {
  const session = await getShopkeeperSession();
  if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const [rows] = await getDatabase().execute(
    `SELECT id, requested_name, requested_address, requested_image_url, reason, status, created_at
     FROM shop_change_requests WHERE shopkeeper_id = ? ORDER BY created_at DESC LIMIT 20`,
    [session.id]
  );
  return NextResponse.json({ requests: rows });
}

export async function POST(request: Request) {
  const session = await getShopkeeperSession();
  if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const body = await request.json();
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const address = typeof body?.address === "string" ? body.address.trim() : "";
  const imageUrl = typeof body?.image_url === "string" ? body.image_url.trim() : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if ((!name && !address && !imageUrl) || !reason || name.length > 160 || address.length > 500 || imageUrl.length > 1000 || reason.length > 1000) {
    return NextResponse.json({ error: "Provide at least one valid change and a reason." }, { status: 400 });
  }
  await getDatabase().execute(
    `INSERT INTO shop_change_requests
     (shop_id, shopkeeper_id, requested_name, requested_address, requested_image_url, reason)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [session.shopId, session.id, name || null, address || null, imageUrl || null, reason]
  );
  return NextResponse.json({ success: true }, { status: 201 });
}
