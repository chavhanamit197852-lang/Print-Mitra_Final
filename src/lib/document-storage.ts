import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const DEFAULT_STORAGE_DIRECTORY = path.join(process.cwd(), ".private-uploads");

function getStorageDirectory(): string {
  return process.env.PRIVATE_UPLOAD_DIR?.trim() || DEFAULT_STORAGE_DIRECTORY;
}

export function createStorageKey(mimeType: string): string {
  const extension =
    mimeType === "application/pdf"
      ? ".pdf"
      : mimeType === "image/png"
        ? ".png"
        : ".jpg";

  return `${randomUUID()}${extension}`;
}

export async function savePrivateDocument(
  storageKey: string,
  bytes: Uint8Array
): Promise<void> {
  const directory = getStorageDirectory();
  await mkdir(directory, { recursive: true });

  const target = path.resolve(directory, storageKey);
  if (path.dirname(target) !== path.resolve(directory)) {
    throw new Error("Invalid private storage key.");
  }

  await writeFile(target, bytes, { flag: "wx" });
}

export async function readPrivateDocument(storageKey: string): Promise<Buffer> {
  const directory = path.resolve(getStorageDirectory());
  const target = path.resolve(directory, storageKey);

  if (path.dirname(target) !== directory) {
    throw new Error("Invalid private storage key.");
  }

  return readFile(target);
}

export async function removePrivateDocument(storageKey: string): Promise<void> {
  const directory = path.resolve(getStorageDirectory());
  const target = path.resolve(directory, storageKey);

  if (path.dirname(target) !== directory) {
    throw new Error("Invalid private storage key.");
  }

  try {
    await unlink(target);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error
      ? error.code
      : undefined;

    if (code !== "ENOENT") throw error;
  }
}

export function calculateDocumentHash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
