import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import { writeAdminAudit } from "@/lib/admin-audit";
import type { RowDataPacket } from "mysql2";

export async function GET(request: Request) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const search = (new URL(request.url).searchParams.get("search") || "").trim().slice(0, 100);
  const [rows] = await getDatabase().execute<RowDataPacket[]>(
    `SELECT u.id, u.name, u.email, u.image, u.is_active, u.created_at,
            COUNT(o.id) AS orders
     FROM users u LEFT JOIN print_orders o ON o.user_id = u.id
     WHERE (? = '' OR u.name LIKE ? OR u.email LIKE ?)
     GROUP BY u.id ORDER BY u.created_at DESC LIMIT 200`,
    [search, `%${search}%`, `%${search}%`]
  );
  return NextResponse.json({ users: rows });
}

export async function PATCH(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await request.json();
  const id = Number(body?.id);
  const active = body?.is_active;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!Number.isInteger(id) || typeof active !== "boolean") return NextResponse.json({ error: "Invalid user decision." }, { status: 400 });
  if (!active && !reason) return NextResponse.json({ error: "A reason is required to suspend a user." }, { status: 400 });
  await getDatabase().execute("UPDATE users SET is_active = ? WHERE id = ?", [active ? 1 : 0, id]);
  await writeAdminAudit(admin.id, active ? "user_restored" : "user_suspended", "user", String(id), reason);
  return NextResponse.json({ success: true });
}
