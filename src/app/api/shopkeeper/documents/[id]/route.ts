import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { readPrivateDocument } from "@/lib/document-storage";
import { getShopkeeperSession } from "@/lib/shopkeeper-auth";
import type { RowDataPacket } from "mysql2";

type DocumentRow = RowDataPacket & {
  storage_key: string;
  original_name: string;
  mime_type: string;
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const shopkeeper = await getShopkeeperSession();
    if (!shopkeeper) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Invalid document." }, { status: 400 });
    }

    const database = getDatabase();
    const [rows] = await database.execute<DocumentRow[]>(
      `SELECT ds.storage_key, ds.original_name, ds.mime_type
       FROM print_documents pd
       INNER JOIN document_storage ds ON ds.id = pd.storage_id
       INNER JOIN print_orders po ON po.id = pd.order_id
       WHERE pd.id = ? AND po.shop_id = ?
       LIMIT 1`,
      [id, shopkeeper.shopId]
    );

    if (!rows.length) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }

    const document = rows[0];
    const bytes = await readPrivateDocument(document.storage_key);

    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": document.mime_type,
        "Content-Disposition": `inline; filename="${document.original_name.replace(/["\r\n]/g, "")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Shopkeeper document access failed:", error);
    return NextResponse.json({ error: "Could not access this document." }, { status: 500 });
  }
}
