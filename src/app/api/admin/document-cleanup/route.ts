import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { writeAdminAudit } from "@/lib/admin-audit";

const execFileAsync = promisify(execFile);

type CleanupSummary = {
  considered: number;
  deleted: number;
  missing: number;
  failed: number;
};

function isCleanupSummary(value: unknown): value is CleanupSummary {
  if (!value || typeof value !== "object") return false;
  const summary = value as Record<string, unknown>;
  return ["considered", "deleted", "missing", "failed"].every(
    (key) =>
      Number.isInteger(summary[key]) &&
      Number(summary[key]) >= 0
  );
}

export async function POST() {
  let adminId: string | undefined;
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ error: "Please sign in as an admin." }, { status: 401 });
    }
    adminId = admin.id;

    await writeAdminAudit(
      admin.id,
      "document_cleanup_triggered",
      "document_storage",
      undefined,
      "Manual document cleanup requested from the admin dashboard."
    );

    const { stdout } = await execFileAsync(
      process.execPath,
      [path.join(process.cwd(), "scripts", "cleanup-documents.mjs"), "--manual"],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        env: {
          ...process.env,
          DOCUMENT_CLEANUP_ADMIN_ID: admin.id,
        },
        maxBuffer: 64 * 1024,
        timeout: 120_000,
      }
    );
    const summary: unknown = JSON.parse(stdout);
    if (!isCleanupSummary(summary)) {
      throw new Error("The cleanup worker returned an invalid summary.");
    }

    await writeAdminAudit(
      admin.id,
      "document_cleanup_completed",
      "document_storage",
      undefined,
      `Considered ${summary.considered}; deleted ${summary.deleted}; missing ${summary.missing}; failed ${summary.failed}.`
    );

    return NextResponse.json({ success: true, summary });
  } catch (error) {
    console.error(
      "Admin document cleanup failed:",
      error instanceof Error ? error.message : "Unknown error."
    );
    if (adminId) {
      try {
        await writeAdminAudit(
          adminId,
          "document_cleanup_failed",
          "document_storage",
          undefined,
          "Manual document cleanup failed. See the server log for details."
        );
      } catch (auditError) {
        console.error(
          "Could not write the failed document cleanup audit entry:",
          auditError instanceof Error ? auditError.message : "Unknown error."
        );
      }
    }
    return NextResponse.json(
      { error: "Document cleanup could not be completed. Check the server logs." },
      { status: 500 }
    );
  }
}
