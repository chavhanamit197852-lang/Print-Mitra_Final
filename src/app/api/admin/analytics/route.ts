import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import type { RowDataPacket } from "mysql2";

const allowedRanges = new Set([7, 30, 90]);

export async function GET(request: Request) {
  try {
    if (!(await getAdminSession())) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const requestedDays = Number(new URL(request.url).searchParams.get("days") || 30);
    const days = allowedRanges.has(requestedDays) ? requestedDays : 30;
    const database = getDatabase();
    const [daily] = await database.execute<RowDataPacket[]>(
      `SELECT DATE(created_at) AS date,
              COUNT(*) AS orders,
              COALESCE(SUM(CASE WHEN status = 'Completed' THEN total_amount ELSE 0 END), 0) AS revenue
       FROM print_orders
       WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY DATE(created_at)
       ORDER BY date ASC`,
      [days]
    );
    const [statuses] = await database.execute<RowDataPacket[]>(
      `SELECT status, COUNT(*) AS total
       FROM print_orders
       WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY status`,
      [days]
    );
    const [shops] = await database.execute<RowDataPacket[]>(
      `SELECT shop_name, COUNT(*) AS orders,
              COALESCE(SUM(CASE WHEN status = 'Completed' THEN total_amount ELSE 0 END), 0) AS revenue
       FROM print_orders
       WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY shop_name
       ORDER BY revenue DESC, orders DESC
       LIMIT 10`,
      [days]
    );
    const [users] = await database.execute<RowDataPacket[]>(
      `SELECT DATE(created_at) AS date, COUNT(*) AS users
       FROM users
       WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY DATE(created_at)
       ORDER BY date ASC`,
      [days]
    );
    const [periods] = await database.execute<RowDataPacket[]>(
      `SELECT
         COALESCE(SUM(CASE WHEN created_at >= DATE_SUB(CURDATE(), INTERVAL 1 DAY) AND status = 'Completed' THEN total_amount ELSE 0 END), 0) AS daily_revenue,
         COALESCE(SUM(CASE WHEN created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) AND status = 'Completed' THEN total_amount ELSE 0 END), 0) AS weekly_revenue,
         COALESCE(SUM(CASE WHEN created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) AND status = 'Completed' THEN total_amount ELSE 0 END), 0) AS monthly_revenue
       FROM print_orders`
    );

    return NextResponse.json({ days, daily, statuses, shops, users, periods: periods[0] || {} });
  } catch (error) {
    console.error("Admin analytics failed:", error);
    return NextResponse.json({ error: "Could not load analytics." }, { status: 500 });
  }
}
