import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/db";
import { writeAdminAudit } from "@/lib/admin-audit";

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const [rows] = await getDatabase().execute(
    `SELECT c.*, u.name AS student_name, u.email AS student_email,
            sk.name AS shopkeeper_name, sk.email AS shopkeeper_email
     FROM complaints c
     LEFT JOIN users u ON u.id = c.user_id
     LEFT JOIN shopkeeper_accounts sk ON sk.id = c.shopkeeper_id
     ORDER BY c.created_at DESC LIMIT 200`
  );
  return NextResponse.json({ complaints: rows });
}

export async function PATCH(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await request.json();
  const id = Number(body?.id);
  const status = body?.status;
  const resolution = typeof body?.resolution === "string" ? body.resolution.trim() : "";
  if (!Number.isInteger(id) || !["In Review", "Resolved", "Rejected"].includes(status) || !resolution || resolution.length > 1000) {
    return NextResponse.json({ error: "A status and resolution are required." }, { status: 400 });
  }
  await getDatabase().execute(
    `UPDATE complaints SET status = ?, resolution = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?`,
    [status, resolution, admin.id, id]
  );
  await writeAdminAudit(admin.id, `complaint_${status.toLowerCase().replace(" ", "_")}`, "complaint", String(id), resolution);
  return NextResponse.json({ success: true });
}
