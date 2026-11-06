import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import {
  createAdminSession,
  getAdminCookieOptions,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import type { RowDataPacket } from "mysql2";

type AdminRow = RowDataPacket & {
  id: number | string;
  name: string;
  email: string;
  password_hash: string;
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!email || !password || email.length > 320 || password.length > 128) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const [rows] = await getDatabase().execute<AdminRow[]>(
      `SELECT id, name, email, password_hash
       FROM admin_accounts WHERE LOWER(email) = ? AND is_active = 1 LIMIT 1`,
      [email]
    );
    if (!rows.length || !(await verifyAdminPassword(password, rows[0].password_hash))) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    await getDatabase().execute(
      "UPDATE admin_accounts SET last_login_at = NOW() WHERE id = ?",
      [rows[0].id]
    );
    const response = NextResponse.json({ success: true });
    response.cookies.set("pm_admin_session", createAdminSession(String(rows[0].id)), getAdminCookieOptions());
    return response;
  } catch (error) {
    console.error("Admin login failed:", error);
    return NextResponse.json({ error: "Unable to log in. Please try again." }, { status: 500 });
  }
}
