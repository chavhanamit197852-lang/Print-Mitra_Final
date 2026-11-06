import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import { writeAdminAudit } from "@/lib/admin-audit";
import type { RowDataPacket } from "mysql2";

export async function GET() {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const [rows] = await getDatabase().execute<RowDataPacket[]>(
    `SELECT id, shop_name, contact_name, email, phone, address,
            description, operating_hours, status, decision_reason, created_at
     FROM shop_applications ORDER BY created_at DESC LIMIT 200`
  );
  return NextResponse.json({ applications: rows });
}

export async function PATCH(request: Request) {
  let connection;
  try {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    const body = await request.json();
    const id = Number(body?.id);
    const status = body?.status;
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!Number.isInteger(id) || !["Approved", "Rejected", "Suspended"].includes(status)) {
      return NextResponse.json({ error: "Invalid application decision." }, { status: 400 });
    }
    if (status !== "Approved" && !reason) {
      return NextResponse.json({ error: "A reason is required for this decision." }, { status: 400 });
    }

    const database = getDatabase();
    connection = await database.getConnection();
    await connection.beginTransaction();
    const [applicationRows] = await connection.execute<RowDataPacket[]>(
      "SELECT * FROM shop_applications WHERE id = ? FOR UPDATE",
      [id]
    );
    if (!applicationRows.length) {
      await connection.rollback();
      return NextResponse.json({ error: "Application not found." }, { status: 404 });
    }
    const application = applicationRows[0];
    let shopId: string | null = null;
    if (status === "Approved") {
      const [shopResult] = await connection.execute(
        `INSERT INTO shops (name, address, is_active)
         VALUES (?, ?, 1)
         ON DUPLICATE KEY UPDATE address = VALUES(address), is_active = 1`,
        [application.shop_name, application.address]
      );
      if ("insertId" in shopResult && shopResult.insertId) {
        shopId = String(shopResult.insertId);
      } else {
        const [existing] = await connection.execute<RowDataPacket[]>(
          "SELECT id FROM shops WHERE name = ? LIMIT 1",
          [application.shop_name]
        );
        shopId = existing[0] ? String(existing[0].id) : null;
      }
      if (shopId) {
        await connection.execute(
          `INSERT INTO shop_prices (shop_id)
           VALUES (?) ON DUPLICATE KEY UPDATE shop_id = VALUES(shop_id)`,
          [shopId]
        );
      }
    }
    await connection.execute(
      `UPDATE shop_applications
       SET status = ?, decision_reason = ?, reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [status, reason || null, admin.id, id]
    );
    await connection.commit();
    await writeAdminAudit(admin.id, `application_${status.toLowerCase()}`, "shop_application", String(id), reason);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Admin application decision failed:", error);
    return NextResponse.json({ error: "Could not update application." }, { status: 500 });
  } finally {
    connection?.release();
  }
}
