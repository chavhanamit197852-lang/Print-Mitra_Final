
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getDatabase } from "@/lib/db";
import type { RowDataPacket } from "mysql2";

type OrderRow = RowDataPacket & {
  id: number | string;
  document: string | null;
  document_count: number | string;
  mime_types: string | null;
  shop: string;
  created_at: Date | string;
  pages: number | string;
  copies: number | string;
  otp: string | null;
  amount: number | string;
  status: "Pending" | "Completed" | "Rejected" | "Expired";
  expires_at: Date | string;
  completed_at: Date | string | null;
  rejected_at: Date | string | null;
  rejection_reason: string | null;
};

export async function GET() {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Please sign in to view your orders." },
        { status: 401 }
      );
    }

    const database = getDatabase();

    await database.execute(
      `UPDATE print_orders
       SET status = 'Expired'
       WHERE user_id = ?
         AND status = 'Pending'
         AND expires_at <= UTC_TIMESTAMP()`,
      [session.user.id]
    );

    const [rows] = await database.execute<OrderRow[]>(
      `SELECT
         o.id,
         GROUP_CONCAT(
           d.file_name ORDER BY d.id SEPARATOR ', '
         ) AS document,
         COUNT(DISTINCT d.id) AS document_count,
         GROUP_CONCAT(
           DISTINCT d.mime_type ORDER BY d.mime_type SEPARATOR ','
         ) AS mime_types,
         o.shop_name AS shop,
         o.created_at,
         COALESCE(SUM(d.pages), 0) AS pages,
         COALESCE(
           SUM(
             CASE
               WHEN d.id IS NULL THEN 0
               ELSE COALESCE(
                 CAST(
                   JSON_UNQUOTE(
                     JSON_EXTRACT(d.settings_json, '$.copies')
                   ) AS UNSIGNED
                 ),
                 1
               )
             END
           ),
           0
         ) AS copies,
         CASE
           WHEN o.status = 'Pending'
             AND o.expires_at > UTC_TIMESTAMP()
           THEN o.otp
           ELSE NULL
         END AS otp,
         o.total_amount AS amount,
         o.status,
         o.expires_at,
         o.completed_at,
         o.rejected_at,
         o.rejection_reason
       FROM print_orders o
       LEFT JOIN print_documents d
         ON d.order_id = o.id
       WHERE o.user_id = ?
       GROUP BY
         o.id,
         o.shop_name,
         o.created_at,
         o.total_amount,
         o.status,
         o.expires_at,
         o.otp,
         o.completed_at,
         o.rejected_at,
         o.rejection_reason
       ORDER BY o.created_at DESC`,
      [session.user.id]
    );

    return NextResponse.json(rows, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("Order history load failed:", error);

    return NextResponse.json(
      { error: "Could not load your order history." },
      { status: 500 }
    );
  }
}
