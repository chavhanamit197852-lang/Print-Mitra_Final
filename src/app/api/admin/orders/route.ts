import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import type { RowDataPacket } from "mysql2";

export async function GET(request: Request) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const status = params.get("status") || "";
  const search = (params.get("search") || "").trim().slice(0, 100);
  const page = Math.max(1, Number(params.get("page") || 1));
  const pageSize = 25;
  const conditions = ["1 = 1"];
  const values: Array<string | number> = [];
  if (["Pending", "Completed", "Rejected", "Expired"].includes(status)) {
    conditions.push("o.status = ?");
    values.push(status);
  }
  if (search) {
    conditions.push("(CAST(o.id AS CHAR) = ? OR o.shop_name LIKE ? OR u.name LIKE ? OR u.email LIKE ?)");
    values.push(search, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const where = conditions.join(" AND ");
  const database = getDatabase();
  const [count] = await database.execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM print_orders o LEFT JOIN users u ON u.id = o.user_id WHERE ${where}`,
    values
  );
  const [orders] = await database.execute<RowDataPacket[]>(
    `SELECT o.id, o.shop_name, o.total_amount, o.status, o.created_at,
            o.expires_at, u.name AS student_name, u.email AS student_email,
            COUNT(d.id) AS documents, COALESCE(SUM(d.pages), 0) AS pages
     FROM print_orders o LEFT JOIN users u ON u.id = o.user_id
     LEFT JOIN print_documents d ON d.order_id = o.id
     WHERE ${where}
     GROUP BY o.id, u.name, u.email
     ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
    [...values, pageSize, (page - 1) * pageSize]
  );
  const total = Number(count[0]?.total || 0);
  return NextResponse.json({ orders, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
}
