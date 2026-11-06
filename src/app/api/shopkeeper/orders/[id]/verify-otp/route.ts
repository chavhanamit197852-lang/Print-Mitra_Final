import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getDatabase } from "@/lib/db";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";
import { createNotificationSafely } from "@/lib/notifications";
import type { RowDataPacket, ResultSetHeader } from "mysql2";

type OrderRow = RowDataPacket & {
  id: number | string;
  user_id: number | string;
  otp: string;
  status: "Pending" | "Completed" | "Rejected" | "Expired";
  expires_at: Date | string;
  otp_attempts: number;
  otp_locked_until: Date | string | null;
};

const MAX_ATTEMPTS = 5;

function safeOtpMatch(expected: string, received: string): boolean {
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);

  return (
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

export async function POST(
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
    const otp = typeof body?.otp === "string" ? body.otp.trim() : "";
    if (!/^\d{4}$/.test(otp)) {
      return NextResponse.json({ error: "Enter the four-digit OTP." }, { status: 400 });
    }

    const database = getDatabase();
    connection = await database.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.execute<OrderRow[]>(
      `SELECT id, user_id, otp, status, expires_at, otp_attempts, otp_locked_until
       FROM print_orders
       WHERE id = ? AND shop_id = ?
       LIMIT 1
       FOR UPDATE`,
      [id, shopkeeper.shopId]
    );

    if (!rows.length) {
      await connection.rollback();
      return NextResponse.json({ error: "Order not found for your shop." }, { status: 404 });
    }

    const order = rows[0];
    const now = Date.now();
    const lockedUntil = order.otp_locked_until
      ? new Date(order.otp_locked_until).getTime()
      : 0;

    if (order.status !== "Pending") {
      await connection.rollback();
      return NextResponse.json({ error: `This order is already ${order.status.toLowerCase()}.` }, { status: 409 });
    }

    if (new Date(order.expires_at).getTime() <= now) {
      await connection.execute(
        "UPDATE print_orders SET status = 'Expired' WHERE id = ? AND status = 'Pending'",
        [id]
      );
      await connection.commit();
      return NextResponse.json({ error: "This order has expired." }, { status: 409 });
    }

    if (lockedUntil > now || Number(order.otp_attempts) >= MAX_ATTEMPTS) {
      await connection.rollback();
      return NextResponse.json(
        { error: "OTP verification is temporarily locked. Try again later." },
        { status: 429 }
      );
    }

    if (!safeOtpMatch(String(order.otp), otp)) {
      const attempts = Number(order.otp_attempts) + 1;
      const lockSql =
        attempts >= MAX_ATTEMPTS
          ? "DATE_ADD(NOW(), INTERVAL 15 MINUTE)"
          : "NULL";

      await connection.execute<ResultSetHeader>(
        `UPDATE print_orders
         SET otp_attempts = ?, otp_locked_until = ${lockSql}
         WHERE id = ? AND status = 'Pending'`,
        [attempts, id]
      );
      await connection.commit();

      return NextResponse.json(
        {
          error:
            attempts >= MAX_ATTEMPTS
              ? "Too many incorrect attempts. Try again later."
              : "Incorrect OTP.",
        },
        { status: attempts >= MAX_ATTEMPTS ? 429 : 401 }
      );
    }

    await connection.execute(
      `UPDATE print_orders
       SET status = 'Completed',
           completed_at = NOW(),
           completed_by = ?,
           otp_locked_until = NULL
       WHERE id = ? AND shop_id = ? AND status = 'Pending'`,
      [shopkeeper.id, id, shopkeeper.shopId]
    );
    await connection.commit();
    await createNotificationSafely({
      userId: order.user_id,
      orderId: id,
      type: "order_completed",
      title: "Print order completed",
      message: "Your print order has been marked as completed. Thank you for using PrintMitra.",
    });

    return NextResponse.json({
      success: true,
      message: "Order marked as completed.",
      orderId: id,
      status: "Completed",
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("OTP rollback failed:", rollbackError);
      }
    }
    console.error("Shopkeeper OTP verification failed:", error);
    return NextResponse.json({ error: "Could not verify the order OTP." }, { status: 500 });
  } finally {
    connection?.release();
  }
}
