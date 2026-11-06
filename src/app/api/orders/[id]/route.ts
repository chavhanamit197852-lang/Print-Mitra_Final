
import { NextResponse } from "next/server";

export async function PATCH() {
  return NextResponse.json(
    {
      error:
        "Order rejection is unavailable until shop authentication is configured.",
    },
    { status: 403 }
  );
}
