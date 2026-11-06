import { cookies } from "next/headers";
import { getDatabase } from "@/lib/db";
import {
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import type { RowDataPacket } from "mysql2";

const COOKIE_NAME = "pm_admin_session";
const SESSION_DURATION = 8 * 60 * 60;

export type AdminSession = {
  id: string;
  name: string;
  email: string;
};

function getSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("ADMIN_SESSION_SECRET must contain at least 32 characters.");
  }
  return secret;
}

function sign(value: string) {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

export function createAdminSession(id: string) {
  const payload = Buffer.from(
    JSON.stringify({ id, exp: Math.floor(Date.now() / 1000) + SESSION_DURATION })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token: string): string | null {
  try {
    const [payload, signature] = token.split(".");
    if (!payload || !signature) return null;
    const expected = Buffer.from(sign(payload));
    const received = Buffer.from(signature);
    if (
      expected.length !== received.length ||
      !timingSafeEqual(expected, received)
    ) {
      return null;
    }
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      id?: string;
      exp?: number;
    };
    return data.id && data.exp && data.exp > Date.now() / 1000
      ? String(data.id)
      : null;
  } catch {
    return null;
  }
}

export function getAdminCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION,
  };
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  const id = token ? verifyToken(token) : null;
  if (!id) return null;

  const database = getDatabase();
  const [rows] = await database.execute<
    Array<RowDataPacket & { id: number | string; name: string; email: string }>
  >(
    `SELECT id, name, email FROM admin_accounts
     WHERE id = ? AND is_active = 1 LIMIT 1`,
    [id]
  );
  return rows.length
    ? { id: String(rows[0].id), name: rows[0].name, email: rows[0].email }
    : null;
}

export async function hashAdminPassword(password: string) {
  if (password.length < 12 || password.length > 128) {
    throw new Error("Password must contain between 12 and 128 characters.");
  }
  const salt = randomBytes(16).toString("base64url");
  const key = await new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, (error, derived) =>
      error ? reject(error) : resolve(derived)
    )
  );
  return `scrypt$${salt}$${key.toString("base64url")}`;
}

export async function verifyAdminPassword(password: string, stored: string) {
  try {
    const [algorithm, salt, encoded] = stored.split("$");
    if (algorithm !== "scrypt" || !salt || !encoded) return false;
    const expected = Buffer.from(encoded, "base64url");
    const actual = await new Promise<Buffer>((resolve, reject) =>
      scrypt(password, salt, expected.length, (error, derived) =>
        error ? reject(error) : resolve(derived)
      )
    );
    return (
      expected.length === actual.length && timingSafeEqual(expected, actual)
    );
  } catch {
    return false;
  }
}

export { COOKIE_NAME };
