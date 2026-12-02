import { createPool } from "mysql2/promise";
import { randomUUID } from "node:crypto";
import { readFile, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const STORAGE_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:pdf|docx|png|jpg)$/i;
const BATCH_SIZE = 100;

function getOptions() {
  const trigger = process.argv[2];
  if (trigger !== "--scheduled" && trigger !== "--manual") {
    throw new Error("Specify --scheduled or --manual.");
  }

  const adminId = process.env.DOCUMENT_CLEANUP_ADMIN_ID || "";
  if (trigger === "--manual" && !/^\d+$/.test(adminId)) {
    throw new Error("A valid admin ID is required for a manual cleanup.");
  }

  const testMode = process.env.DOCUMENT_CLEANUP_TEST_MODE === "true";
  if (!testMode && process.env.DOCUMENT_CLEANUP_ENABLED !== "true") {
    throw new Error(
      "Document cleanup is disabled. Enable it only after verifying the upload volume and database migration."
    );
  }

  let testStorageId = "";
  let testAgeSeconds = 0;

  if (testMode) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Test cleanup mode is not allowed in production.");
    }

    const database = process.env.MYSQL_DATABASE || "";
    const confirmedDatabase =
      process.env.DOCUMENT_CLEANUP_TEST_DATABASE || "";
    if (
      confirmedDatabase !== database ||
      !/(^|[_-])(test|testing|dev|development)([_-]|$)/i.test(database)
    ) {
      throw new Error(
        "Test cleanup requires an explicitly confirmed test or development database."
      );
    }

    testStorageId = process.env.DOCUMENT_CLEANUP_TEST_STORAGE_ID || "";
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        testStorageId
      )
    ) {
      throw new Error("Test cleanup requires one valid storage ID.");
    }

    testAgeSeconds = Number(
      process.env.DOCUMENT_CLEANUP_TEST_AGE_SECONDS || "60"
    );
    if (
      !Number.isInteger(testAgeSeconds) ||
      testAgeSeconds < 1 ||
      testAgeSeconds > 86400
    ) {
      throw new Error(
        "Test cleanup age must be an integer between 1 and 86400 seconds."
      );
    }
  }

  return { trigger, adminId: adminId || null, testMode, testStorageId, testAgeSeconds };
}

function getStorageDirectory() {
  const provider = process.env.STORAGE_PROVIDER || "local";
  if (provider !== "local") {
    throw new Error(`Unsupported document storage provider: ${provider}`);
  }

  return path.resolve(
    process.env.LOCAL_STORAGE_PATH ||
      process.env.PRIVATE_UPLOAD_DIR ||
      path.join(homedir(), ".printmitra", "uploads")
  );
}

async function assertStorageVolumeMounted(directory) {
  if (process.env.REQUIRE_STORAGE_VOLUME_MOUNT !== "true") return;

  const mountInfo = await readFile("/proc/self/mountinfo", "utf8");
  const isMounted = mountInfo
    .split("\n")
    .some((entry) => entry.split(" ")[4] === directory);
  if (!isMounted) {
    throw new Error("The configured private storage volume is not mounted.");
  }
}

async function removeStoredFile(storageKey) {
  if (!STORAGE_KEY_PATTERN.test(storageKey)) {
    const error = new Error("Storage reference is not a valid UUID filename.");
    error.code = "INVALID_STORAGE_KEY";
    throw error;
  }

  const directory = getStorageDirectory();
  const target = path.resolve(directory, storageKey);
  if (path.dirname(target) !== directory) {
    const error = new Error("Storage reference is outside the configured volume.");
    error.code = "INVALID_STORAGE_KEY";
    throw error;
  }

  try {
    await unlink(target);
    return "deleted";
  } catch (error) {
    if (error && typeof error === "object" && error.code === "ENOENT") {
      return "missing";
    }
    throw error;
  }
}

function getErrorCode(error) {
  return error && typeof error === "object" && "code" in error
    ? String(error.code).slice(0, 40)
    : "UNKNOWN";
}

async function main() {
  const options = getOptions();
  const { MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE } =
    process.env;
  const port = Number(process.env.MYSQL_PORT || 3306);

  if (!MYSQL_HOST || !MYSQL_USER || !MYSQL_PASSWORD || !MYSQL_DATABASE) {
    throw new Error("Missing required MySQL connection environment variables.");
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("MYSQL_PORT must be a valid TCP port.");
  }

  const pool = createPool({
    host: MYSQL_HOST,
    port,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD,
    database: MYSQL_DATABASE,
    timezone: "Z",
    waitForConnections: true,
    connectionLimit: 1,
  });
  let connection;
  let transactionOpen = false;

  try {
    connection = await pool.getConnection();
    await connection.query("SET time_zone = '+00:00'");
    await assertStorageVolumeMounted(getStorageDirectory());

    const eligibility =
      options.testMode
        ? `ds.id = ?
           AND ds.created_at <= DATE_SUB(
             UTC_TIMESTAMP(),
             INTERVAL ${options.testAgeSeconds} SECOND
           )`
        : "ds.expires_at <= UTC_TIMESTAMP()";
    const runId = randomUUID();
    const parameters = options.testMode
      ? [options.testStorageId, runId]
      : [runId];
    const summary = { considered: 0, deleted: 0, missing: 0, failed: 0 };

    while (true) {
      await connection.beginTransaction();
      transactionOpen = true;
      const [documents] = await connection.execute(
        `SELECT ds.id, ds.storage_key
         FROM document_storage ds
         WHERE ds.status IN ('Uploaded', 'Attached', 'Expired')
           AND ${eligibility}
           AND NOT EXISTS (
             SELECT 1
             FROM document_cleanup_log dcl
             WHERE dcl.storage_id = ds.id
               AND dcl.run_id = ?
               AND dcl.outcome = 'failed'
           )
           AND NOT EXISTS (
             SELECT 1
             FROM print_documents pd
             INNER JOIN print_orders po ON po.id = pd.order_id
             WHERE pd.storage_id = ds.id
               AND po.status = 'Pending'
               AND po.expires_at > UTC_TIMESTAMP()
           )
           AND NOT EXISTS (
             SELECT 1
             FROM print_job_items pji
             INNER JOIN print_jobs pj ON pj.id = pji.print_job_id
               WHERE (pji.storage_id = ds.id OR pji.storage_key = ds.storage_key)
               AND (
                 pji.status IN ('Preparing', 'Queued', 'Printing')
                 OR pj.status IN ('Preparing', 'Queued', 'Printing')
               )
           )
         ORDER BY ds.expires_at, ds.id
         LIMIT ${BATCH_SIZE}
         FOR UPDATE SKIP LOCKED`,
        parameters
      );

      for (const document of documents) {
        summary.considered += 1;
        let outcome;
        let errorCode = null;
        try {
          outcome = await removeStoredFile(document.storage_key);
        } catch (error) {
          outcome = "failed";
          errorCode = getErrorCode(error);
        }

        if (outcome === "failed") {
          summary.failed += 1;
        } else {
          summary[outcome] += 1;
          await connection.execute(
            "UPDATE document_storage SET status = 'Deleted' WHERE id = ?",
            [document.id]
          );
        }

        await connection.execute(
          `INSERT INTO document_cleanup_log
               (storage_id, run_id, trigger_type, requested_by_admin_id, outcome, error_code)
             VALUES (?, ?, ?, ?, ?, ?)`,
          [
            document.id,
            runId,
            options.trigger === "--manual" ? "admin" : "scheduled",
            options.adminId,
            outcome,
            errorCode,
          ]
        );
      }

      await connection.commit();
      transactionOpen = false;
      if (documents.length < BATCH_SIZE) break;
    }

    process.stdout.write(
      JSON.stringify({
        considered: summary.considered,
        deleted: summary.deleted,
        missing: summary.missing,
        failed: summary.failed,
      })
    );
  } catch (error) {
    if (transactionOpen) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error(
          "Document cleanup rollback failed:",
          rollbackError instanceof Error ? rollbackError.message : "Unknown error."
        );
      }
    }
    throw error;
  } finally {
    connection?.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(
    "Document cleanup failed:",
    error instanceof Error ? error.message : "Unknown error."
  );
  process.exitCode = 1;
});
