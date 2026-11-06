import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-auth";
import type { RowDataPacket } from "mysql2";

export async function GET() {
  try {
    if (!(await getAdminSession())) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
    const database = getDatabase();
    const queries = await Promise.all([
      database.execute<RowDataPacket[]>("SELECT COUNT(*) AS total FROM users"),
      database.execute<RowDataPacket[]>("SELECT COUNT(*) AS total, SUM(is_active = 1) AS active FROM shops"),
      database.execute<RowDataPacket[]>("SELECT COUNT(*) AS total FROM shopkeeper_accounts"),
      database.execute<RowDataPacket[]>("SELECT status, COUNT(*) AS total FROM print_orders GROUP BY status"),
      database.execute<RowDataPacket[]>(
        "SELECT COUNT(*) AS total, COALESCE(SUM(total_amount), 0) AS revenue FROM print_orders WHERE status = 'Completed'"
      ),
      database.execute<RowDataPacket[]>(
        "SELECT COUNT(*) AS total FROM shop_applications WHERE status = 'Pending'"
      ),
      database.execute<RowDataPacket[]>(
        "SELECT id, shop_name, contact_name, email, status, created_at FROM shop_applications ORDER BY created_at DESC LIMIT 10"
      ),
    ]);

    const statusRows = queries[3][0] as RowDataPacket[];
    const counts = Object.fromEntries(statusRows.map((row) => [row.status, Number(row.total)]));
    return NextResponse.json({
      success: true,
      stats: {
        students: Number((queries[0][0] as RowDataPacket[])[0]?.total || 0),
        shops: (queries[1][0] as RowDataPacket[])[0] || {},
        shopkeepers: Number((queries[2][0] as RowDataPacket[])[0]?.total || 0),
        applicationsPending: Number((queries[5][0] as RowDataPacket[])[0]?.total || 0),
        orders: counts,
        completedRevenue: Number((queries[4][0] as RowDataPacket[])[0]?.revenue || 0),
        recentApplications: queries[6][0],
      },
    });
  } catch (error) {
    console.error("Admin dashboard failed:", error);
    return NextResponse.json({ error: "Could not load admin dashboard." }, { status: 500 });
  }
}
