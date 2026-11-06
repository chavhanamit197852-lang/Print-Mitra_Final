
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import {
  createShopkeeperSession,
  getShopkeeperCookieOptions,
  verifyShopkeeperPassword,
} from "@/lib/shopkeeper-auth";

type AccountRow = {
  id: number | string;
  name: string;
  email: string;
  password_hash: string;
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const password =
      typeof body.password === "string" ? body.password : "";

    if (!email || !password || email.length > 320 || password.length > 128) {
      return NextResponse.json(
        { error: "Enter a valid email and password." },
        { status: 400 }
      );
    }

    const database = getDatabase();

    const [rows] = (await database.execute(
      `SELECT
         sk.id,
         sk.name,
         sk.email,
         sk.password_hash
       FROM shopkeeper_accounts sk
       INNER JOIN shops s ON s.id = sk.shop_id
       WHERE LOWER(sk.email) = ?
         AND sk.is_active = 1
         AND sk.approval_status = 'Approved'
         AND s.is_active = 1
       LIMIT 1`,
      [email]
    )) as [AccountRow[], unknown];

    if (!rows.length) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const account = rows[0];

    const validPassword = await verifyShopkeeperPassword(
      password,
      account.password_hash
    );

    if (!validPassword) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await database.execute(
      "UPDATE shopkeeper_accounts SET last_login_at = NOW() WHERE id = ?",
      [account.id]
    );

    const token = createShopkeeperSession(String(account.id));

    const response = NextResponse.json({
      success: true,
      message: "Login successful.",
      user: {
        id: String(account.id),
        name: account.name,
        email: account.email,
      },
    });

    response.cookies.set(
      "pm_shopkeeper_session",
      token,
      getShopkeeperCookieOptions()
    );

    return response;
  } catch (error) {
    console.error("Shopkeeper login error:", error);

    return NextResponse.json(
      { error: "Unable to log in. Please try again." },
      { status: 500 }
    );
  }
}
