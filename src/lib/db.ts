import mysql, { type Pool } from "mysql2/promise";

let pool: Pool | undefined;

export function getDatabase(): Pool {
  if (!pool) {
    const {
      MYSQL_HOST,
      MYSQL_PORT,
      MYSQL_USER,
      MYSQL_PASSWORD,
      MYSQL_DATABASE,
      MYSQL_SSL,
    } = process.env;

    if (!MYSQL_HOST || !MYSQL_USER || !MYSQL_PASSWORD || !MYSQL_DATABASE) {
      throw new Error(
        "Missing MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, or MYSQL_DATABASE environment variables."
      );
    }

    const port = Number(MYSQL_PORT || 3306);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("MYSQL_PORT must be a valid TCP port.");
    }

    if (MYSQL_SSL && MYSQL_SSL !== "true" && MYSQL_SSL !== "false") {
      throw new Error("MYSQL_SSL must be set to 'true' or 'false'.");
    }

    pool = mysql.createPool({
      host: MYSQL_HOST,
      port,
      user: MYSQL_USER,
      password: MYSQL_PASSWORD,
      database: MYSQL_DATABASE,
      ...(MYSQL_SSL === "true"
        ? {
            ssl: {
              minVersion: "TLSv1.2",
              rejectUnauthorized: true,
            },
          }
        : {}),
      timezone: "Z",
      waitForConnections: true,
      connectionLimit: 10,
      namedPlaceholders: true,
    });
    pool.pool.on("connection", (connection) => {
      void connection
        .promise()
        .query("SET time_zone = '+00:00'")
        .catch((error: unknown) => {
          console.error(
            "Could not set the MySQL session timezone to UTC:",
            error
          );
          connection.destroy();
        });
    });
  }

  return pool;
}
