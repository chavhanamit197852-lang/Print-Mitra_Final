
import { cookies } from "next/headers";
import { getDatabase } from "@/lib/db";
import {
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

const COOKIE_NAME = "pm_shopkeeper_session";
const SESSION_DURATION = 12 * 60 * 60;

type ShopkeeperRow = {
  id: number | string;
  name: string;
  email: string;
  shop_id: number | string;
  shop_name: string;
};

export type ShopkeeperSession = {
  id: string;
  name: string;
  email: string;
  shopId: string;
  shopName: string;
};

function getSecret(): string {
  const secret = process.env.SHOPKEEPER_SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "SHOPKEEPER_SESSION_SECRET must contain at least 32 characters."
    );
  }

  return secret;
}

function sign(value: string): string {
  return createHmac("sha256", getSecret())
    .update(value)
    .digest("base64url");
}

function createSessionToken(id: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      id,
      exp: Math.floor(Date.now() / 1000) + SESSION_DURATION,
    })
  ).toString("base64url");

  return `${payload}.${sign(payload)}`;
}

function verifySessionToken(token: string): string | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const [payload, signature] = parts;
    const expected = Buffer.from(sign(payload), "base64url");
    const received = Buffer.from(signature, "base64url");

    if (
      expected.length !== received.length ||
      !timingSafeEqual(expected, received)
    ) {
      return null;
    }

    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { id?: string; exp?: number };

    if (
      !data.id ||
      !data.exp ||
      data.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return String(data.id);
  } catch {
    return null;
  }
}

export function getShopkeeperCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION,
  };
}

export function createShopkeeperSession(id: string): string {
  return createSessionToken(id);
}

export async function getShopkeeperSession(): Promise<ShopkeeperSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) return null;

  const id = verifySessionToken(token);
  if (!id) return null;

  const database = getDatabase();

  const [rows] = (await database.execute(
    `SELECT
       sk.id,
       sk.name,
       sk.email,
       sk.shop_id,
       s.name AS shop_name
     FROM shopkeeper_accounts sk
     INNER JOIN shops s ON s.id = sk.shop_id
     WHERE sk.id = ?
       AND sk.is_active = 1
       AND sk.approval_status = 'Approved'
       AND s.is_active = 1
     LIMIT 1`,
    [id]
  )) as [ShopkeeperRow[], unknown];

  if (!rows.length) return null;

  const account = rows[0];

  return {
    id: String(account.id),
    name: account.name,
    email: account.email,
    shopId: String(account.shop_id),
    shopName: account.shop_name,
  };
}

export async function hashShopkeeperPassword(
  password: string
): Promise<string> {
  if (password.length < 12 || password.length > 128) {
    throw new Error("Password must contain between 12 and 128 characters.");
  }

  const salt = randomBytes(16).toString("base64url");

  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });

  return `scrypt$${salt}$${key.toString("base64url")}`;
}

export async function verifyShopkeeperPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  try {
    const [algorithm, salt, storedKey] = storedHash.split("$");

    if (algorithm !== "scrypt" || !salt || !storedKey) {
      return false;
    }

    const expected = Buffer.from(storedKey, "base64url");

    const actual = await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, expected.length, (error, derivedKey) => {
        if (error) reject(error);
        else resolve(derivedKey);
      });
    });

    return (
      expected.length === actual.length &&
      timingSafeEqual(expected, actual)
    );
  } catch {
    return false;
  }
}

export { COOKIE_NAME };
