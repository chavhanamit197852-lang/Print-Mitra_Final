import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getDatabase } from "@/lib/db";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";

export async function GET() {
  const session = await auth();
  const shopkeeper = await getShopkeeperSession();
  if (!session?.user?.id && !shopkeeper) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const database = getDatabase();
  const [rows] = await database.execute(
    `SELECT id, order_id, subject, description, status, resolution, created_at
     FROM complaints
     WHERE user_id = ? OR shopkeeper_id = ?
     ORDER BY created_at DESC LIMIT 50`,
    [session?.user?.id || null, shopkeeper?.id || null]
  );
  return NextResponse.json({ complaints: rows });
}

export async function POST(request: Request) {
  const session = await auth();
  const shopkeeper = await getShopkeeperSession();
  if (!session?.user?.id && !shopkeeper) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const body = await request.json();
  const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const orderId = body?.order_id ? Number(body.order_id) : null;
  if (!subject || !description || subject.length > 180 || description.length > 2000 || (orderId !== null && !Number.isInteger(orderId))) {
    return NextResponse.json({ error: "Provide a valid complaint subject and description." }, { status: 400 });
  }
  await getDatabase().execute(
    `INSERT INTO complaints (user_id, shopkeeper_id, order_id, subject, description)
     VALUES (?, ?, ?, ?, ?)`,
    [session?.user?.id || null, shopkeeper?.id || null, orderId, subject, description]
  );
  return NextResponse.json({ success: true }, { status: 201 });
}
