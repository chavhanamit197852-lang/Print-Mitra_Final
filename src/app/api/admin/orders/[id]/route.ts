import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import { writeAdminAudit } from "@/lib/admin-audit";
import type { RowDataPacket } from "mysql2";

const statuses = new Set(["Pending", "Completed", "Rejected", "Expired"]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { id } = await context.params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid order." }, { status: 400 });
  const database = getDatabase();
  const [orders] = await database.execute<RowDataPacket[]>(
    `SELECT o.*, u.name AS student_name, u.email AS student_email
     FROM print_orders o LEFT JOIN users u ON u.id = o.user_id
     WHERE o.id = ? LIMIT 1`,
    [id]
  );
  if (!orders.length) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  const [documents] = await database.execute<RowDataPacket[]>(
    `SELECT id, file_name, mime_type, pages, dimensions, price, settings_json
     FROM print_documents WHERE order_id = ? ORDER BY id`,
    [id]
  );
  return NextResponse.json({ order: orders[0], documents });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const status = body?.status;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!/^\d+$/.test(id) || !statuses.has(status) || !reason || reason.length > 500) {
    return NextResponse.json({ error: "A valid status and reason are required." }, { status: 400 });
  }
  const database = getDatabase();
  const [result] = await database.execute(
    `UPDATE print_orders
     SET status = ?,
         rejected_at = CASE WHEN ? = 'Rejected' THEN NOW() ELSE rejected_at END,
         rejection_reason = CASE WHEN ? = 'Rejected' THEN ? ELSE rejection_reason END
     WHERE id = ?`,
    [status, status, status, reason, id]
  );
  if (!("affectedRows" in result) || result.affectedRows !== 1) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }
  await writeAdminAudit(admin.id, "order_status_override", "order", id, `${status}: ${reason}`);
  return NextResponse.json({ success: true, status });
}
