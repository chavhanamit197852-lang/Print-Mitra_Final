import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";
import type { RowDataPacket } from "mysql2";

const fields = [
  "black_white_price",
  "colour_price",
  "premium_fee",
  "spiral_binding_fee",
  "stapling_fee",
  "a3_multiplier",
  "double_sided_multiplier",
] as const;

function validPrice(value: unknown, maximum: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= maximum;
}

export async function GET() {
  try {
    const shopkeeper = await getShopkeeperSession();
    if (!shopkeeper) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

    const database = getDatabase();
    const [rows] = await database.execute<RowDataPacket[]>(
      `SELECT black_white_price, colour_price, premium_fee,
              spiral_binding_fee, stapling_fee, a3_multiplier,
              double_sided_multiplier, updated_at
       FROM shop_prices WHERE shop_id = ? LIMIT 1`,
      [shopkeeper.shopId]
    );
    return NextResponse.json({ pricing: rows[0] || null });
  } catch (error) {
    console.error("Shopkeeper pricing load failed:", error);
    return NextResponse.json({ error: "Could not load shop pricing." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const shopkeeper = await getShopkeeperSession();
    if (!shopkeeper) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

    const body = await request.json();
    const values = fields.map((field) => body?.[field]);
    const maximums = [1000, 1000, 1000, 5000, 5000, 10, 2];

    if (values.some((value, index) => !validPrice(value, maximums[index]))) {
      return NextResponse.json({ error: "Enter valid non-negative pricing values." }, { status: 400 });
    }

    const database = getDatabase();
    const [existing] = await database.execute<RowDataPacket[]>(
      "SELECT id FROM shop_prices WHERE shop_id = ? LIMIT 1",
      [shopkeeper.shopId]
    );

    if (!existing.length) {
      return NextResponse.json({ error: "Pricing is not configured for this shop." }, { status: 404 });
    }

    await database.execute(
      `UPDATE shop_prices
       SET black_white_price = ?, colour_price = ?, premium_fee = ?,
           spiral_binding_fee = ?, stapling_fee = ?, a3_multiplier = ?,
           double_sided_multiplier = ?
       WHERE shop_id = ?`,
      [...values, shopkeeper.shopId]
    );

    return NextResponse.json({ success: true, message: "Pricing updated." });
  } catch (error) {
    console.error("Shopkeeper pricing update failed:", error);
    return NextResponse.json({ error: "Could not update shop pricing." }, { status: 500 });
  }
}
