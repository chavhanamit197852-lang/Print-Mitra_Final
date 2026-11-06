import { getDatabase } from "@/lib/db";

export async function writeAdminAudit(
  adminId: string,
  action: string,
  entityType: string,
  entityId?: string,
  reason?: string
) {
  await getDatabase().execute(
    `INSERT INTO admin_audit_logs
       (admin_id, action, entity_type, entity_id, reason)
     VALUES (?, ?, ?, ?, ?)`,
    [adminId, action, entityType, entityId || null, reason || null]
  );
}
