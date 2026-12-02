import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";
import type { RowDataPacket } from "mysql2";

type OrderRow = RowDataPacket & {
  id: number | string;
  otp: string;
  document: string | null;
  document_ids: string | null;
  student_name: string | null;
  student_email: string | null;
  created_at: Date | string;
  pages: number | string;
  copies: number | string;
  amount: number | string;
  status: "Pending" | "Completed" | "Rejected" | "Expired";
  expires_at: Date | string;
  rejection_reason: string | null;
};

const allowedStatuses = new Set(["Pending", "Completed", "Rejected", "Expired"]);

export async function GET(request: Request) {
  try {
    const shopkeeper = await getShopkeeperSession();

    if (!shopkeeper) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const url = new URL(request.url);
    const requestedStatus = url.searchParams.get("status") || "";
    const status = allowedStatuses.has(requestedStatus) ? requestedStatus : "";
    const search = (url.searchParams.get("search") || "").trim();
    if (search.length > 4 || (search && !/^\d+$/.test(search))) {
      return NextResponse.json(
        { error: "Search using up to four OTP digits." },
        { status: 400 }
      );
    }
    const requestedPage = Number(url.searchParams.get("page") || "1");
    const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const pageSize = 20;
    const offset = (page - 1) * pageSize;
    const conditions = ["o.shop_id = ?"];
    const values: Array<string | number> = [shopkeeper.shopId];

    if (status) {
      conditions.push("o.status = ?");
      values.push(status);
    }

    if (search) {
      conditions.push("o.otp LIKE ?");
      values.push(`%${search}%`);
    }

    const whereClause = conditions.join(" AND ");
    const database = getDatabase();

    await database.execute(
      `UPDATE print_orders
       SET status = 'Expired'
       WHERE shop_id = ? AND status = 'Pending' AND expires_at <= UTC_TIMESTAMP()`,
      [shopkeeper.shopId]
    );

    const [countRows] = await database.execute<RowDataPacket[]>(
      `SELECT COUNT(DISTINCT o.id) AS total
       FROM print_orders o
       LEFT JOIN print_documents d ON d.order_id = o.id
       LEFT JOIN users u ON u.id = o.user_id
       WHERE ${whereClause}`,
      values
    );

    const [orders] = await database.execute<OrderRow[]>(
      `SELECT
         o.id,
         o.otp,
         GROUP_CONCAT(d.file_name ORDER BY d.id SEPARATOR ', ') AS document,
         GROUP_CONCAT(d.id ORDER BY d.id SEPARATOR ',') AS document_ids,
         u.name AS student_name,
         u.email AS student_email,
         o.created_at,
         COALESCE(SUM(d.pages), 0) AS pages,
         COALESCE(
           SUM(
             CASE
               WHEN d.id IS NULL THEN 0
               ELSE COALESCE(
                 CAST(JSON_UNQUOTE(JSON_EXTRACT(d.settings_json, '$.copies')) AS UNSIGNED),
                 1
               )
             END
           ),
           0
         ) AS copies,
         o.total_amount AS amount,
         o.status,
         o.expires_at,
         o.rejection_reason
       FROM print_orders o
       LEFT JOIN print_documents d ON d.order_id = o.id
       LEFT JOIN users u ON u.id = o.user_id
       WHERE ${whereClause}
       GROUP BY o.id, o.otp, u.name, u.email, o.created_at, o.total_amount,
                o.status, o.expires_at, o.rejection_reason
       ORDER BY o.created_at DESC
       LIMIT ? OFFSET ?`,
      [...values, pageSize, offset]
    );

    const total = Number(countRows[0]?.total || 0);

    return NextResponse.json({
      orders,
      shop: shopkeeper.shopName,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error("Shopkeeper orders failed:", error);
    return NextResponse.json({ error: "Could not load shop orders." }, { status: 500 });
  }
}
