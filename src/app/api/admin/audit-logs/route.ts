import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import type { RowDataPacket } from "mysql2";

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const [rows] = await getDatabase().execute<RowDataPacket[]>(
    `SELECT l.id, l.action, l.entity_type, l.entity_id, l.reason,
            l.created_at, a.name AS admin_name
     FROM admin_audit_logs l INNER JOIN admin_accounts a ON a.id = l.admin_id
     ORDER BY l.created_at DESC LIMIT 200`
  );
  return NextResponse.json({ logs: rows });
}
