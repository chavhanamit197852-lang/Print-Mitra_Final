export const ALLOWED_DOCUMENT_TYPES = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
} as const;

const DEFAULT_MAX_UPLOAD_SIZE = 15 * 1024 * 1024;

export function getMaxUploadSizeBytes(): number {
  const configured = Number(process.env.MAX_UPLOAD_SIZE_BYTES);

  if (!Number.isInteger(configured) || configured < 1) {
    return DEFAULT_MAX_UPLOAD_SIZE;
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
    return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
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
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  return false;
}

export function createSafeDisplayName(fileName: string): string {
  const normalized = fileName.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const withoutPath = normalized.replace(/^.*[\\/]/, "");

  return withoutPath.slice(0, 255) || "uploaded-document";
}
