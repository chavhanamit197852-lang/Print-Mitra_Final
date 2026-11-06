import mysql from "mysql2/promise";

const required = ["MYSQL_HOST", "MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE"];
for (const name of required) {
  if (!process.env[name]) throw new Error(`${name} is required.`);
}

if (!process.env.RESEND_API_KEY || !process.env.NOTIFICATION_FROM_EMAIL) {
  throw new Error("RESEND_API_KEY and NOTIFICATION_FROM_EMAIL are required.");
}

const database = await mysql.createConnection({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
});

try {
  const [rows] = await database.query(`
    SELECT o.id, o.notification_id, n.title, n.message, u.email
    FROM notification_outbox o
    INNER JOIN notifications n ON n.id = o.notification_id
    INNER JOIN users u ON u.id = n.user_id
    WHERE o.status IN ('Pending', 'Failed')
      AND o.available_at <= NOW()
      AND o.attempts < 5
    ORDER BY o.created_at
    LIMIT 25
  `);

  for (const row of rows) {
    await database.execute(
      `UPDATE notification_outbox
       SET status = 'Processing', attempts = attempts + 1
       WHERE id = ? AND status IN ('Pending', 'Failed')`,
      [row.id]
    );

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.NOTIFICATION_FROM_EMAIL,
          to: [row.email],
          subject: `PrintMitra: ${row.title}`,
          text: row.message,
        }),
      });

      if (!response.ok) {
        throw new Error(`Resend returned ${response.status}: ${await response.text()}`);
      }

      await database.execute(
        `UPDATE notification_outbox
         SET status = 'Sent', sent_at = NOW(), last_error = NULL
         WHERE id = ?`,
        [row.id]
      );
      console.log(`Sent notification ${row.notification_id} to ${row.email}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown delivery error";
      await database.execute(
        `UPDATE notification_outbox
         SET status = CASE WHEN attempts >= 5 THEN 'Failed' ELSE 'Pending' END,
             available_at = DATE_ADD(NOW(), INTERVAL attempts * 5 MINUTE),
             last_error = ?
         WHERE id = ?`,
        [message.slice(0, 500), row.id]
      );
      console.error(`Notification ${row.notification_id} failed: ${message}`);
    }
  }
} finally {
  await database.end();
}
