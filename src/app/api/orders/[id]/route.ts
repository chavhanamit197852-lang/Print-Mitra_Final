
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";
import { createNotificationSafely } from "@/lib/notifications";
import type { RowDataPacket } from "mysql2";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let connection;

  try {
    const shopkeeper = await getShopkeeperSession();
    if (!shopkeeper) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }

    const body = await request.json();
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!reason || reason.length > 500) {
      return NextResponse.json({ error: "A rejection reason is required." }, { status: 400 });
    }

    const database = getDatabase();
    connection = await database.getConnection();
    await connection.beginTransaction();

    const [orderRows] = await connection.execute<RowDataPacket[]>(
      `SELECT user_id FROM print_orders WHERE id = ? AND shop_id = ? LIMIT 1`,
      [id, shopkeeper.shopId]
    );
    const [result] = await connection.execute(
      `UPDATE print_orders
       SET status = 'Rejected',
           rejected_at = NOW(),
           rejected_by = ?,
           rejection_reason = ?
       WHERE id = ?
         AND shop_id = ?
         AND status = 'Pending'
         AND expires_at > UTC_TIMESTAMP()`,
      [shopkeeper.id, reason, id, shopkeeper.shopId]
    );

    if (!("affectedRows" in result) || result.affectedRows !== 1) {
      await connection.rollback();
      return NextResponse.json(
        { error: "Only active pending orders can be rejected." },
        { status: 409 }
      );
    }

    await connection.commit();
    if (orderRows[0]?.user_id) {
      await createNotificationSafely({
        userId: orderRows[0].user_id,
        orderId: id,
        type: "order_rejected",
        title: "Print order rejected",
        message: `The shop could not accept your order. Reason: ${reason}`,
      });
    }
    return NextResponse.json({
      success: true,
      message: "Order rejected.",
      orderId: id,
      status: "Rejected",
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Order rejection rollback failed:", rollbackError);
      }
    }
    console.error("Shopkeeper order rejection failed:", error);
    return NextResponse.json({ error: "Could not reject the order." }, { status: 500 });
  } finally {
    connection?.release();
  }
}