import type { PoolConnection, ResultSetHeader } from "mysql2/promise";
import { getDatabase } from "@/lib/db";

type NotificationInput = {
  userId: string | number;
  orderId?: string | number;
  type: string;
  title: string;
  message: string;
};

type NotificationWriter = Pick<PoolConnection, "execute">;

export async function createNotification(
  input: NotificationInput,
  writer: NotificationWriter = getDatabase()
) {
  const [result] = await writer.execute<ResultSetHeader>(
    `INSERT INTO notifications (user_id, order_id, type, title, message)
     VALUES (?, ?, ?, ?, ?)`,
    [
      input.userId,
      input.orderId ?? null,
      input.type,
      input.title,
      input.message,
    ]
  );

  await writer.execute(
    `INSERT INTO notification_outbox (notification_id, channel)
     VALUES (?, 'email')`,
    [result.insertId]
  );

  return result.insertId;
}

export async function createNotificationSafely(input: NotificationInput) {
  try {
    return await createNotification(input);
  } catch (error) {
    console.error("Notification creation failed:", error);
    return null;
  }
}
