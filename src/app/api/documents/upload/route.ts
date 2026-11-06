import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getDatabase } from "@/lib/db";
import {
  createSafeDisplayName,
  getMaxDocumentsPerOrder,
  getMaxUploadSizeBytes,
  hasValidFileSignature,
  isAllowedDocumentType,
} from "@/lib/document-validation";
import {
  calculateDocumentHash,
  createStorageKey,
  removePrivateDocument,
  savePrivateDocument,
} from "@/lib/document-storage";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";

export async function POST(request: Request) {
  const savedStorageKeys: string[] = [];
  let connection: PoolConnection | undefined;

  try {
    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json(
        { success: false, error: { code: "UNAUTHENTICATED", message: "Please sign in before uploading documents." } },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const files = formData
      .getAll("files")
      .filter((value): value is File => value instanceof File);

    if (!files.length || files.length > getMaxDocumentsPerOrder()) {
      return NextResponse.json(
        { success: false, error: { code: "INVALID_FILE_COUNT", message: `Upload between 1 and ${getMaxDocumentsPerOrder()} documents.` } },
        { status: 400 }
      );
    }

    const uploaded: Array<{
      id: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
    }> = [];
    const preparedFiles: Array<{
      fileName: string;
      mimeType: string;
      bytes: Uint8Array;
    }> = [];

    for (const file of files) {
      const fileName = createSafeDisplayName(file.name);
      const bytes = new Uint8Array(await file.arrayBuffer());

      if (
        !isAllowedDocumentType(file.type, fileName) ||
        bytes.length < 1 ||
        bytes.length > getMaxUploadSizeBytes() ||
        !hasValidFileSignature(file.type, bytes)
      ) {
        return NextResponse.json(
          { success: false, error: { code: "INVALID_FILE", message: `${fileName} is not a valid supported document.` } },
          { status: 400 }
        );
      }

      preparedFiles.push({ fileName, mimeType: file.type, bytes });
    }

    const database = getDatabase();
    connection = await database.getConnection();
    await connection.beginTransaction();

    for (const file of preparedFiles) {
      const { fileName, mimeType, bytes } = file;
      const storageKey = createStorageKey(mimeType);
      await savePrivateDocument(storageKey, bytes);
      savedStorageKeys.push(storageKey);

      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO document_storage (
           id, user_id, storage_key, original_name, mime_type,
           size_bytes, sha256, status, expires_at
         )
         VALUES (UUID(), ?, ?, ?, ?, ?, ?, 'Uploaded',
                 DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
        [
          userId,
          storageKey,
          fileName,
          mimeType,
          bytes.length,
          calculateDocumentHash(bytes),
        ]
      );

      const [rows] = await connection.query<(RowDataPacket & { id: string })[]>(
        "SELECT id FROM document_storage WHERE storage_key = ? LIMIT 1",
        [storageKey]
      );

      if (!result.affectedRows || !rows.length) {
        throw new Error("Could not save uploaded document metadata.");
      }

      uploaded.push({
        id: rows[0].id,
        fileName,
        mimeType,
        sizeBytes: bytes.length,
      });
    }

    await connection.commit();

    return NextResponse.json(
      { success: true, data: { documents: uploaded }, message: "Documents uploaded securely." },
      { status: 201 }
    );
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Upload metadata rollback failed:", rollbackError);
      }
    }

    for (const storageKey of savedStorageKeys) {
      try {
        await removePrivateDocument(storageKey);
      } catch (cleanupError) {
        console.error("Private upload cleanup failed:", cleanupError);
      }
    }

    console.error("Document upload failed:", error);
    return NextResponse.json(
      { success: false, error: { code: "UPLOAD_FAILED", message: "Could not upload the documents. Please try again." } },
      { status: 500 }
    );
  } finally {
    connection?.release();
  }
}
