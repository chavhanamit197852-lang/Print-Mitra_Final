import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import type { RowDataPacket } from "mysql2";

function csvCell(value: unknown) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  try {
    if (!(await getAdminSession())) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const params = new URL(request.url).searchParams;
    const status = params.get("status") || "";
    const conditions = ["1 = 1"];
    const values: string[] = [];
    if (["Pending", "Completed", "Rejected", "Expired"].includes(status)) {
      conditions.push("o.status = ?");
      values.push(status);
    }

    const database = getDatabase();
    const [orders] = await database.execute<RowDataPacket[]>(
      `SELECT o.id, o.created_at, u.name AS student_name, u.email AS student_email,
              o.shop_name, o.total_amount, o.status
       FROM print_orders o
       LEFT JOIN users u ON u.id = o.user_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY o.created_at DESC
       LIMIT 10000`,
      values
    );

    const header = ["Order", "Date", "Student", "Email", "Shop", "Amount", "Status"];
    const lines = [
      header.map(csvCell).join(","),
      ...orders.map((order) =>
        [
          `PM-${order.id}`,
          order.created_at,
          order.student_name,
          order.student_email,
          order.shop_name,
          order.total_amount,
          order.status,
        ].map(csvCell).join(",")
      ),
    ];

    return new NextResponse(lines.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="printmitra-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Admin order export failed:", error);
    return NextResponse.json({ error: "Could not export orders." }, { status: 500 });
  }
}
