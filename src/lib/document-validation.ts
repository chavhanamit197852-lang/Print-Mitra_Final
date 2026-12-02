export const ALLOWED_DOCUMENT_TYPES = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
} as const;

const DEFAULT_MAX_TOTAL_UPLOAD_SIZE = 100 * 1024 * 1024;

/**
 * Maximum combined size, in bytes, for all documents in one print order.
 * MAX_UPLOAD_SIZE_BYTES is retained as the environment-variable name for
 * compatibility, but it now represents the combined order limit.
 */
export function getMaxUploadSizeBytes(): number {
  const configured = Number(process.env.MAX_UPLOAD_SIZE_BYTES);

  if (!Number.isSafeInteger(configured) || configured < 1) {
    return DEFAULT_MAX_TOTAL_UPLOAD_SIZE;
  }

  return configured;
}

export function getMaxDocumentsPerOrder(): number {
  const configured = Number(process.env.MAX_DOCUMENTS_PER_ORDER);

  if (!Number.isInteger(configured) || configured < 1) {
    return 10;
  }

  return configured;
}

export function getExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf(".");
  return lastDot >= 0 ? fileName.slice(lastDot).toLowerCase() : "";
}

export function isAllowedDocumentType(
  mimeType: string,
  fileName: string
): boolean {
  const extensions =
    ALLOWED_DOCUMENT_TYPES[
      mimeType as keyof typeof ALLOWED_DOCUMENT_TYPES
    ];

  return Boolean(extensions?.includes(getExtension(fileName) as never));
}

export function hasValidFileSignature(
  mimeType: string,
  bytes: Uint8Array
): boolean {
  if (mimeType === "application/pdf") {
    return bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  }

  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    // DOCX is an Open XML ZIP package. This checks its ZIP signature;
    // it is not a full semantic validation of the DOCX package contents.
    return (
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04
    );
  }

  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mimeType === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  return false;
}

export function createSafeDisplayName(fileName: string): string {
  const normalized = fileName.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const withoutPath = normalized.replace(/^.*[\\/]/, "");

  return withoutPath.slice(0, 255) || "uploaded-document";
}
