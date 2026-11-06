import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getDatabase } from "@/lib/db";
import type { RowDataPacket, ResultSetHeader } from "mysql2";

type NotificationRow = RowDataPacket & {
  id: number | string;
  order_id: number | string | null;
  type: string;
  title: string;
  message: string;
  read_at: Date | string | null;
  created_at: Date | string;
};

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Please sign in to view notifications." }, { status: 401 });
    }

    const database = getDatabase();
    const [notifications] = await database.execute<NotificationRow[]>(
      `SELECT id, order_id, type, title, message, read_at, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`,
      [session.user.id]
    );
    const [unreadRows] = await database.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS unread_count
       FROM notifications
       WHERE user_id = ? AND read_at IS NULL`,
      [session.user.id]
    );

    return NextResponse.json(
      {
        notifications,
        unreadCount: Number(unreadRows[0]?.unread_count || 0),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("Notification load failed:", error);
    return NextResponse.json({ error: "Could not load notifications." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Please sign in to update notifications." }, { status: 401 });
    }

    const body: unknown = await request.json();
    const markAll = typeof body === "object" && body !== null && "all" in body && body.all === true;
    const notificationId =
      typeof body === "object" && body !== null && "id" in body
        ? String(body.id)
        : "";

    const database = getDatabase();
    let result: ResultSetHeader;
    if (markAll) {
      [result] = await database.execute<ResultSetHeader>(
        `UPDATE notifications
         SET read_at = COALESCE(read_at, NOW())
         WHERE user_id = ? AND read_at IS NULL`,
        [session.user.id]
      );
    } else if (/^\d+$/.test(notificationId)) {
      [result] = await database.execute<ResultSetHeader>(
        `UPDATE notifications
         SET read_at = COALESCE(read_at, NOW())
         WHERE id = ? AND user_id = ?`,
        [notificationId, session.user.id]
      );
    } else {
      return NextResponse.json({ error: "Provide a notification id or mark all as read." }, { status: 400 });
    }

    return NextResponse.json({ success: true, updated: result.affectedRows });
  } catch (error) {
    console.error("Notification update failed:", error);
    return NextResponse.json({ error: "Could not update notifications." }, { status: 500 });
  }
}
