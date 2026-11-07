import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import { writeAdminAudit } from "@/lib/admin-audit";
import type { RowDataPacket } from "mysql2";

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const [rows] = await getDatabase().execute(
    `SELECT r.*, s.name AS shop_name, sk.name AS shopkeeper_name, sk.email AS shopkeeper_email
     FROM shop_change_requests r
     INNER JOIN shops s ON s.id = r.shop_id
     INNER JOIN shopkeeper_accounts sk ON sk.id = r.shopkeeper_id
     ORDER BY r.created_at DESC LIMIT 200`
  );
  return NextResponse.json({ requests: rows });
}

export async function PATCH(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await request.json();
  const id = Number(body?.id);
  const status = body?.status;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!Number.isInteger(id) || !["Approved", "Rejected"].includes(status) || !reason) {
    return NextResponse.json({ error: "A decision and reason are required." }, { status: 400 });
  }
  const database = getDatabase();
  const connection = await database.getConnection();
  try {
    await connection.beginTransaction();
    const [requests] = await connection.execute<(RowDataPacket & Record<string, unknown>)[]>(
      "SELECT * FROM shop_change_requests WHERE id = ? FOR UPDATE", [id]
    );
    if (!requests.length) {
      await connection.rollback();
      return NextResponse.json({ error: "Change request not found." }, { status: 404 });
    }
    const requestRow = requests[0];
    if (status === "Approved") {
      await connection.execute(
        `UPDATE shops SET name = COALESCE(?, name), address = COALESCE(?, address),
         image_url = COALESCE(?, image_url) WHERE id = ?`,
        [requestRow.requested_name, requestRow.requested_address, requestRow.requested_image_url, requestRow.shop_id]
      );
    }
    await connection.execute(
      "UPDATE shop_change_requests SET status = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
      [status, admin.id, id]
    );
    await connection.commit();
    await writeAdminAudit(admin.id, `shop_change_${status.toLowerCase()}`, "shop_change_request", String(id), reason);
    return NextResponse.json({ success: true });
  } catch (error) {
    await connection.rollback();
    console.error("Shop change request decision failed:", error);
    return NextResponse.json({ error: "Could not update change request." }, { status: 500 });
  } finally {
    connection.release();
  }
}
