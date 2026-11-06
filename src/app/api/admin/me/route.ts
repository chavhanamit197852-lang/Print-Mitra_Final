import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";

export async function GET() {
  const admin = await getAdminSession();
  return admin
    ? NextResponse.json({ admin }, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.json({ error: "Unauthorized." }, { status: 401 });
}
