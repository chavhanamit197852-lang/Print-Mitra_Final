import type { PoolConnection, Pool } from "mysql2/promise";
import type { RowDataPacket } from "mysql2";

type DatabaseWriter = Pick<PoolConnection | Pool, "execute">;

export async function assertRoleEmailAvailable(
  email: string,
  role: "admin" | "shopkeeper" | "student",
  writer: DatabaseWriter
) {
  const tables = {
    admin: "shopkeeper_accounts UNION ALL SELECT email FROM users",
    shopkeeper: "admin_accounts UNION ALL SELECT email FROM users",
    student: "admin_accounts UNION ALL SELECT email FROM shopkeeper_accounts",
  } as const;
  const [rows] = await writer.execute<(RowDataPacket & { email: string })[]>(
    `SELECT email FROM (
       SELECT email FROM ${tables[role]}
     ) role_emails WHERE LOWER(email) = LOWER(?) LIMIT 1`,
    [email]
  );

  if (rows.length > 0) {
    throw new Error(`This email is already assigned to another role and cannot be used for ${role}.`);
  }
}
