import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import type { RowDataPacket } from "mysql2";

type ShopRow = RowDataPacket & {
  id: number | string;
  name: string;
  address: string | null;
  image_url: string | null;
  is_active: number;
  is_open: number;
  black_white_price: number | string | null;
  colour_price: number | string | null;
  premium_fee: number | string | null;
  spiral_binding_fee: number | string | null;
  stapling_fee: number | string | null;
  a3_multiplier: number | string | null;
  double_sided_multiplier: number | string | null;
  prices_updated_at: Date | string | null;
};

export async function GET() {
  try {
    const database = getDatabase();
    const [rows] = await database.execute<ShopRow[]>(
      `SELECT
         s.id, s.name, s.address, s.image_url, s.is_active, s.is_open,
         p.black_white_price, p.colour_price, p.premium_fee,
         p.spiral_binding_fee, p.stapling_fee, p.a3_multiplier,
         p.double_sided_multiplier, p.updated_at AS prices_updated_at
       FROM shops s
       LEFT JOIN shop_prices p ON p.shop_id = s.id
       WHERE s.is_active = 1
       ORDER BY s.name ASC`
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          shops: rows.map((shop) => ({
            id: String(shop.id),
            name: shop.name,
            address: shop.address,
            imageUrl: shop.image_url,
            isActive: Boolean(shop.is_active),
            isOpen: Boolean(shop.is_open),
            prices: shop.black_white_price === null ? null : {
              blackWhite: Number(shop.black_white_price),
              colour: Number(shop.colour_price),
              premiumFee: Number(shop.premium_fee),
              spiralBindingFee: Number(shop.spiral_binding_fee),
              staplingFee: Number(shop.stapling_fee),
              a3Multiplier: Number(shop.a3_multiplier),
              doubleSidedMultiplier: Number(shop.double_sided_multiplier),
              updatedAt: shop.prices_updated_at,
            },
          })),
        },
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("Active shop load failed:", error);
    return NextResponse.json(
      { success: false, error: { code: "SHOPS_UNAVAILABLE", message: "Could not load active printing shops." } },
      { status: 500 }
    );
  }
}
