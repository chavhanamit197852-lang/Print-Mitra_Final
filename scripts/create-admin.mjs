import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { randomBytes, scrypt } from "node:crypto";
import mysql from "mysql2/promise";

const rl = createInterface({ input, output });
const email = (await rl.question("Admin email: ")).trim().toLowerCase();
const name = (await rl.question("Admin name: ")).trim();
const password = await rl.question("Admin password (12+ characters): ");
rl.close();

if (!email || !name || password.length < 12) {
  throw new Error("Name/email are required and password must contain at least 12 characters.");
}

const salt = randomBytes(16).toString("base64url");
const key = await new Promise((resolve, reject) =>
  scrypt(password, salt, 64, (error, derived) => error ? reject(error) : resolve(derived))
);
const passwordHash = `scrypt$${salt}$${Buffer.from(key).toString("base64url")}`;
const database = await mysql.createConnection({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
});
await database.execute(
  `INSERT INTO admin_accounts (name, email, password_hash)
   VALUES (?, ?, ?)
   ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash), is_active = 1`,
  [name, email, passwordHash]
);
await database.end();
console.log(`Admin account provisioned for ${email}.`);
