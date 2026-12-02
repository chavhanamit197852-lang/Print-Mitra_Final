import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import { writeAdminAudit } from "@/lib/admin-audit";
import { hashShopkeeperPassword } from "@/lib/shopkeeper-auth";
import type { RowDataPacket } from "mysql2";
import { assertRoleEmailAvailable } from "@/lib/role-email";

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const [rows] = await getDatabase().execute<RowDataPacket[]>(
    `SELECT sk.id, sk.name, sk.email, sk.is_active, sk.approval_status,
            sk.last_login_at, sk.created_at, s.name AS shop_name
     FROM shopkeeper_accounts sk INNER JOIN shops s ON s.id = sk.shop_id
     ORDER BY sk.created_at DESC`
  );
  return NextResponse.json({ shopkeepers: rows });
}

export async function POST(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  let connection;
  try {
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const shopId = Number(body?.shop_id);
    if (!name || name.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 320 || !Number.isInteger(shopId) || password.length < 12 || password.length > 128) {
      return NextResponse.json({ error: "Provide a valid name, email, shop, and password." }, { status: 400 });
    }

    const passwordHash = await hashShopkeeperPassword(password);
    const database = getDatabase();
    connection = await database.getConnection();
    await connection.beginTransaction();
    const [shopRows] = await connection.execute<RowDataPacket[]>(
      "SELECT id FROM shops WHERE id = ? FOR UPDATE",
      [shopId]
    );
    if (!shopRows.length) {
      await connection.rollback();
      return NextResponse.json({ error: "Select an existing shop." }, { status: 400 });
    }

    const [ownerRows] = await connection.execute<RowDataPacket[]>(
      "SELECT id FROM shopkeeper_accounts WHERE shop_id = ? LIMIT 1 FOR UPDATE",
      [shopId]
    );
    if (ownerRows.length) {
      await connection.rollback();
      return NextResponse.json({ error: "This shop already has an owner account." }, { status: 409 });
    }

    await assertRoleEmailAvailable(email, "shopkeeper", connection);
    const [result] = await connection.execute(
      `INSERT INTO shopkeeper_accounts
       (shop_id, name, email, password_hash, is_active, approval_status)
       VALUES (?, ?, ?, ?, 1, 'Approved')`,
      [shopId, name, email, passwordHash]
    );
    const id = "insertId" in result ? String(result.insertId) : "";
    if (!id) throw new Error("Could not retrieve the new shopkeeper ID.");
    await connection.commit();
    await writeAdminAudit(admin.id, "shopkeeper_created", "shopkeeper", id);
    return NextResponse.json({ success: true, id }, { status: 201 });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Shopkeeper creation rollback failed:", rollbackError);
      }
    }
    console.error("Admin shopkeeper creation failed:", error);
    return NextResponse.json({ error: "Could not create shopkeeper. Check the email and shop." }, { status: 409 });
  } finally {
    connection?.release();
  }
}

export async function PATCH(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await request.json();
  const id = Number(body?.id);
  const active = body?.is_active;
  const status = body?.approval_status;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!Number.isInteger(id) || typeof active !== "boolean" || !["Approved", "Rejected", "Suspended"].includes(status)) {
    return NextResponse.json({ error: "Invalid shopkeeper decision." }, { status: 400 });
  }
  if (status !== "Approved" && !reason) return NextResponse.json({ error: "A reason is required." }, { status: 400 });
  await getDatabase().execute(
    `UPDATE shopkeeper_accounts
     SET is_active = ?, approval_status = ?, decision_reason = ?,
         reviewed_by = ?, reviewed_at = NOW()
     WHERE id = ?`,
    [active ? 1 : 0, status, reason || null, admin.id, id]
  );
  await writeAdminAudit(admin.id, `shopkeeper_${status.toLowerCase()}`, "shopkeeper", String(id), reason);
  return NextResponse.json({ success: true });
}
