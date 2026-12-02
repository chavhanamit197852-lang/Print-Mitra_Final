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

const MAX_TOTAL_UPLOAD_SIZE = getMaxUploadSizeBytes;

type ExistingUploadRow = RowDataPacket & {
  size_bytes: number | string;
};

export async function POST(request: Request) {
  const savedStorageKeys: string[] = [];
  let connection: PoolConnection | undefined;

  try {
    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "Please sign in before uploading documents.",
          },
        },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const files = formData
      .getAll("files")
      .filter((value): value is File => value instanceof File);

    const maxDocuments = getMaxDocumentsPerOrder();
    const maxTotalBytes = MAX_TOTAL_UPLOAD_SIZE();

    if (!files.length || files.length > maxDocuments) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_FILE_COUNT",
            message: `Upload between 1 and ${maxDocuments} documents.`,
          },
        },
        { status: 400 }
      );
    }

    // Check declared sizes before reading file contents into memory.
    const declaredBatchBytes = files.reduce((total, file) => total + file.size, 0);
    if (
      !Number.isSafeInteger(declaredBatchBytes) ||
      declaredBatchBytes < 1 ||
      declaredBatchBytes > maxTotalBytes ||
      files.some((file) => file.size < 1 || file.size > maxTotalBytes)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UPLOAD_TOO_LARGE",
            message: `The combined document size cannot exceed ${Math.floor(maxTotalBytes / (1024 * 1024))} MB.`,
          },
        },
        { status: 413 }
      );
    }

    const preparedFiles: Array<{
      fileName: string;
      mimeType: string;
      bytes: Uint8Array;
    }> = [];

    let actualBatchBytes = 0;

    for (const file of files) {
      const fileName = createSafeDisplayName(file.name);
      const mimeType = file.type.toLowerCase();

      if (!isAllowedDocumentType(mimeType, fileName)) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "INVALID_FILE_TYPE",
              message: `${fileName} is not a supported file type. Use PDF, DOCX, JPG or PNG.`,
            },
          },
          { status: 400 }
        );
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      actualBatchBytes += bytes.length;

      if (
        bytes.length < 1 ||
        bytes.length > maxTotalBytes ||
        !hasValidFileSignature(mimeType, bytes)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "INVALID_FILE",
              message: `${fileName} is not a valid supported document.`,
            },
          },
          { status: 400 }
        );
      }

      preparedFiles.push({ fileName, mimeType, bytes });
    }

    if (actualBatchBytes > maxTotalBytes) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UPLOAD_TOO_LARGE",
            message: `The combined document size cannot exceed ${Math.floor(maxTotalBytes / (1024 * 1024))} MB.`,
          },
        },
        { status: 413 }
      );
    }

    const database = getDatabase();
    connection = await database.getConnection();
    await connection.beginTransaction();

    // Include documents uploaded in earlier batches that are still awaiting
    // order placement. Attached/expired documents are not part of this draft.
    const [existingRows] = await connection.execute<ExistingUploadRow[]>(
      `SELECT size_bytes
       FROM document_storage
       WHERE user_id = ?
         AND status = 'Uploaded'
         AND expires_at > UTC_TIMESTAMP()
       FOR UPDATE`,
      [userId]
    );

    const existingBytes = existingRows.reduce(
      (total, row) => total + Number(row.size_bytes),
      0
    );

    if (existingBytes + actualBatchBytes > maxTotalBytes) {
      await connection.rollback();
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "ORDER_UPLOAD_LIMIT_EXCEEDED",
            message: `All documents for one order must total no more than ${Math.floor(maxTotalBytes / (1024 * 1024))} MB. Remove an existing document or start a fresh order.`,
          },
        },
        { status: 413 }
      );
    }

    if (existingRows.length + preparedFiles.length > maxDocuments) {
      await connection.rollback();
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "ORDER_DOCUMENT_LIMIT_EXCEEDED",
            message: `An order can contain no more than ${maxDocuments} documents.`,
          },
        },
        { status: 400 }
      );
    }

    const uploaded: Array<{
      id: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
    }> = [];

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
                 DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))`,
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
      {
        success: true,
        data: { documents: uploaded },
        message: "Documents uploaded securely.",
      },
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
      {
        success: false,
        error: {
          code: "UPLOAD_FAILED",
          message: "Could not upload the documents. Please try again.",
        },
      },
      { status: 500 }
    );
  } finally {
    connection?.release();
  }
}
