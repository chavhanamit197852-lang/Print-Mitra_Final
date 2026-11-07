
import { NextResponse } from "next/server";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";

export async function GET() {
  try {
    const shopkeeper = await getShopkeeperSession();

    if (!shopkeeper) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    return NextResponse.json(
      { shopkeeper, user: shopkeeper },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("Shopkeeper session error:", error);

    return NextResponse.json(
      { error: "Could not verify your session." },
      { status: 500 }
    );
  }
}
