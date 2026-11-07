import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import { writeAdminAudit } from "@/lib/admin-audit";
import type { RowDataPacket } from "mysql2";
import { assertRoleEmailAvailable } from "@/lib/role-email";
import { hashShopkeeperPassword } from "@/lib/shopkeeper-auth";

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const [rows] = await getDatabase().execute<RowDataPacket[]>(
    `SELECT s.id, s.name, s.address, s.image_url, s.is_active, s.is_open, s.created_at,
            COUNT(DISTINCT o.id) AS orders,
            COALESCE(SUM(CASE WHEN o.status = 'Completed' THEN o.total_amount ELSE 0 END), 0) AS revenue
     FROM shops s LEFT JOIN print_orders o ON o.shop_id = s.id
     GROUP BY s.id ORDER BY s.name`
  );
  return NextResponse.json({ shops: rows });
}

export async function POST(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await request.json();
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const address = typeof body?.address === "string" ? body.address.trim() : "";
  const imageUrl = typeof body?.image_url === "string" ? body.image_url.trim() : "";
  const ownerName = typeof body?.owner_name === "string" ? body.owner_name.trim() : "";
  const ownerEmail = typeof body?.owner_email === "string" ? body.owner_email.trim().toLowerCase() : "";
  const ownerPassword = typeof body?.owner_password === "string" ? body.owner_password : "";
  const hasOwner = Boolean(ownerName || ownerEmail || ownerPassword);
  if (!name || name.length > 160 || imageUrl.length > 1000) return NextResponse.json({ error: "Shop name and a valid image URL are required." }, { status: 400 });
  if (hasOwner && (!ownerName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail) || ownerPassword.length < 12)) {
    return NextResponse.json({ error: "Provide a valid owner name, email, and password of at least 12 characters." }, { status: 400 });
  }
  try {
    const database = getDatabase();
    if (hasOwner) await assertRoleEmailAvailable(ownerEmail, "shopkeeper", database);
    const ownerPasswordHash = hasOwner ? await hashShopkeeperPassword(ownerPassword) : null;
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        "INSERT INTO shops (name, address, image_url, is_active, is_open) VALUES (?, ?, ?, 1, 1)",
        [name, address || null, imageUrl || null]
      );
      const shopId = "insertId" in result ? String(result.insertId) : "";
      await connection.execute("INSERT INTO shop_prices (shop_id) VALUES (?)", [shopId]);
      if (hasOwner) {
        await connection.execute(
          `INSERT INTO shopkeeper_accounts
           (shop_id, name, email, password_hash, is_active, approval_status)
           VALUES (?, ?, ?, ?, 1, 'Approved')`,
          [shopId, ownerName, ownerEmail, ownerPasswordHash]
        );
      }
      await connection.commit();
      await writeAdminAudit(admin.id, "shop_created", "shop", shopId);
      if (hasOwner) await writeAdminAudit(admin.id, "shopkeeper_created_with_shop", "shop", shopId);
      return NextResponse.json({ success: true, id: shopId }, { status: 201 });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    console.error("Admin shop creation failed:", error);
    return NextResponse.json({ error: "Could not create shop. Check that the name is unique." }, { status: 409 });
  }
}

export async function PATCH(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await request.json();
  const id = Number(body?.id);
  const active = body?.is_active;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const address = typeof body?.address === "string" ? body.address.trim() : "";
  const imageUrl = typeof body?.image_url === "string" ? body.image_url.trim() : "";
  const open = typeof body?.is_open === "boolean" ? body.is_open : true;
  if (!Number.isInteger(id) || typeof active !== "boolean" || !name || name.length > 160 || imageUrl.length > 1000) {
    return NextResponse.json({ error: "Invalid shop details." }, { status: 400 });
  }
  await getDatabase().execute(
    "UPDATE shops SET name = ?, address = ?, image_url = ?, is_active = ?, is_open = ? WHERE id = ?",
    [name, address || null, imageUrl || null, active ? 1 : 0, open ? 1 : 0, id]
  );
  await writeAdminAudit(admin.id, active ? "shop_activated" : "shop_deactivated", "shop", String(id));
  return NextResponse.json({ success: true });
}
