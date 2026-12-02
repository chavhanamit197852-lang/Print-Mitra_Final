import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import { writeAdminAudit } from "@/lib/admin-audit";
import type { RowDataPacket } from "mysql2";
import { assertRoleEmailAvailable } from "@/lib/role-email";
import { hashShopkeeperPassword } from "@/lib/shopkeeper-auth";

function isValidImageUrl(value: string) {
  if (!value) return true;

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    const [rows] = await getDatabase().execute<RowDataPacket[]>(
      `SELECT s.id, s.name, s.address, s.image_url, s.is_active, s.is_open, s.created_at,
              sk.id AS shopkeeper_id,
              sk.name AS shopkeeper_name,
              sk.email AS shopkeeper_email,
              sk.is_active AS shopkeeper_active,
              sk.approval_status AS shopkeeper_status,
              CASE
                WHEN s.is_active = 0 OR sk.is_active = 0 OR sk.approval_status = 'Suspended'
                  THEN 'Suspended'
                WHEN sk.approval_status = 'Approved'
                  THEN 'Active'
                ELSE 'Pending'
              END AS status,
              COUNT(DISTINCT o.id) AS orders
       FROM shops s
       LEFT JOIN shopkeeper_accounts sk
         ON sk.id = (
           SELECT owner.id
           FROM shopkeeper_accounts owner
           WHERE owner.shop_id = s.id
           ORDER BY
             (owner.is_active = 1 AND owner.approval_status = 'Approved') DESC,
             owner.id DESC
           LIMIT 1
         )
       LEFT JOIN print_orders o ON o.shop_id = s.id
       GROUP BY s.id, sk.id, sk.name, sk.email, sk.is_active, sk.approval_status
       ORDER BY s.name`
    );
    return NextResponse.json({ shops: rows });
  } catch (error) {
    console.error("Admin shops load failed:", error);
    return NextResponse.json({ error: "Could not load shops." }, { status: 500 });
  }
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
  if (!name || name.length > 160 || imageUrl.length > 1000 || !isValidImageUrl(imageUrl)) {
    return NextResponse.json({ error: "Provide a shop name and a valid HTTP or HTTPS image URL." }, { status: 400 });
  }
  if (
    !ownerName ||
    ownerName.length > 255 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail) ||
    ownerEmail.length > 320 ||
    ownerPassword.length < 12 ||
    ownerPassword.length > 128
  ) {
    return NextResponse.json(
      { error: "Provide a valid owner name, email, and password of 12 to 128 characters." },
      { status: 400 }
    );
  }
  try {
    const database = getDatabase();
    await assertRoleEmailAvailable(ownerEmail, "shopkeeper", database);
    const ownerPasswordHash = await hashShopkeeperPassword(ownerPassword);
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        "INSERT INTO shops (name, address, image_url, is_active, is_open) VALUES (?, ?, ?, 1, 1)",
        [name, address || null, imageUrl || null]
      );
      const shopId = "insertId" in result ? String(result.insertId) : "";
      if (!shopId) throw new Error("Could not retrieve the new shop ID.");
      await connection.execute("INSERT INTO shop_prices (shop_id) VALUES (?)", [shopId]);
      await connection.execute(
        `INSERT INTO shopkeeper_accounts
         (shop_id, name, email, password_hash, is_active, approval_status)
         VALUES (?, ?, ?, ?, 1, 'Approved')`,
        [shopId, ownerName, ownerEmail, ownerPasswordHash]
      );
      await connection.commit();
      await writeAdminAudit(admin.id, "shop_created", "shop", shopId);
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
  const action = body?.action === "status" ? "status" : "edit";
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "Invalid shop ID." }, { status: 400 });
  }

  if (action === "status") {
    if (typeof active !== "boolean") {
      return NextResponse.json({ error: "Invalid shop status." }, { status: 400 });
    }

    let connection;
    try {
      connection = await getDatabase().getConnection();
      await connection.beginTransaction();
      const [shops] = await connection.execute<RowDataPacket[]>(
        "SELECT id FROM shops WHERE id = ? FOR UPDATE",
        [id]
      );
      if (!shops.length) {
        await connection.rollback();
        return NextResponse.json({ error: "Shop not found." }, { status: 404 });
      }

      const [owners] = await connection.execute<RowDataPacket[]>(
        `SELECT id FROM shopkeeper_accounts
         WHERE shop_id = ?
         ORDER BY (is_active = 1 AND approval_status = 'Approved') DESC, id DESC
         LIMIT 1
         FOR UPDATE`,
        [id]
      );
      if (!owners.length) {
        await connection.rollback();
        return NextResponse.json(
          { error: "Assign a shopkeeper owner before changing this shop's status." },
          { status: 409 }
        );
      }

      await connection.execute(
        "UPDATE shops SET is_active = ? WHERE id = ?",
        [active ? 1 : 0, id]
      );
      await connection.execute(
        `UPDATE shopkeeper_accounts
         SET is_active = ?, approval_status = ?,
             decision_reason = ?, reviewed_by = ?, reviewed_at = NOW()
         WHERE id = ? AND shop_id = ?`,
        [
          active ? 1 : 0,
          active ? "Approved" : "Suspended",
          active ? null : "Suspended by administrator.",
          admin.id,
          owners[0].id,
          id,
        ]
      );
      await connection.commit();
      await writeAdminAudit(admin.id, active ? "shop_activated" : "shop_suspended", "shop", String(id));
      await writeAdminAudit(
        admin.id,
        active ? "shopkeeper_activated" : "shopkeeper_suspended",
        "shopkeeper",
        String(owners[0].id)
      );
      return NextResponse.json({ success: true });
    } catch (error) {
      if (connection) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          console.error("Admin shop status rollback failed:", rollbackError);
        }
      }
      console.error("Admin shop status update failed:", error);
      return NextResponse.json({ error: "Could not update shop status." }, { status: 500 });
    } finally {
      connection?.release();
    }
  }

  if (
    !name ||
    name.length > 160 ||
    address.length > 500 ||
    imageUrl.length > 1000 ||
    !isValidImageUrl(imageUrl)
  ) {
    return NextResponse.json({ error: "Invalid shop details." }, { status: 400 });
  }
  await getDatabase().execute(
    "UPDATE shops SET name = ?, address = ?, image_url = ? WHERE id = ?",
    [name, address || null, imageUrl || null, id]
  );
  await writeAdminAudit(admin.id, "shop_updated", "shop", String(id));
  return NextResponse.json({ success: true });
}
