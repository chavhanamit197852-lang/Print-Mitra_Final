import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const DEFAULT_STORAGE_DIRECTORY = path.join(homedir(), ".printmitra", "uploads");
const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const STORAGE_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:pdf|docx|png|jpg)$/i;

function getStorageDirectory(): string {
  const provider = process.env.STORAGE_PROVIDER?.trim();
  if (provider && provider !== "local") {
    throw new Error(`Unsupported document storage provider: ${provider}`);
  }

  return path.resolve(/* turbopackIgnore: true */ 
    process.env.LOCAL_STORAGE_PATH?.trim() ||
      process.env.PRIVATE_UPLOAD_DIR?.trim() ||
      DEFAULT_STORAGE_DIRECTORY
  );
}

function getStorageFilePath(storageKey: string) {
  if (!STORAGE_KEY_PATTERN.test(storageKey)) {
    throw new Error("Invalid private storage key.");
  }

  const directory = getStorageDirectory();
  const target = path.resolve(directory, storageKey);
  if (path.dirname(target) !== directory) {
    throw new Error("Invalid private storage key.");
  }

  return { directory, target };
}

async function assertStorageVolumeMounted(directory: string): Promise<void> {
  if (process.env.REQUIRE_STORAGE_VOLUME_MOUNT !== "true") return;

  const mountInfo = await readFile("/proc/self/mountinfo", "utf8");
  const isMounted = mountInfo
    .split("\n")
    .some((entry) => entry.split(" ")[4] === directory);
  if (!isMounted) {
    throw new Error("The configured private storage volume is not mounted.");
  }
}

export function createStorageKey(mimeType: string): string {
  const extension =
    mimeType === "application/pdf"
      ? ".pdf"
      : mimeType === DOCX_MIME_TYPE
        ? ".docx"
        : mimeType === "image/png"
          ? ".png"
          : mimeType === "image/jpeg"
            ? ".jpg"
            : null;

  if (!extension) {
    throw new Error("Unsupported document MIME type for private storage.");
  }

  return `${randomUUID()}${extension}`;
}

export async function savePrivateDocument(
  storageKey: string,
  bytes: Uint8Array
): Promise<void> {
  const { directory, target } = getStorageFilePath(storageKey);
  await assertStorageVolumeMounted(directory);
  await mkdir(directory, { recursive: true });
  await writeFile(target, bytes, { flag: "wx" });
}

export async function readPrivateDocument(storageKey: string): Promise<Buffer> {
  const { directory, target } = getStorageFilePath(storageKey);
  await assertStorageVolumeMounted(directory);
  return readFile(target);
}

export async function removePrivateDocument(storageKey: string): Promise<void> {
  const { directory, target } = getStorageFilePath(storageKey);
  await assertStorageVolumeMounted(directory);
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
