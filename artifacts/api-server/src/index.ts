import app from "./app";
import { logger } from "./lib/logger";
import { db } from "@workspace/db";
import { sessionsTable } from "@workspace/db";
import { lt } from "drizzle-orm";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

// Purge expired sessions every hour to keep the DB clean
async function purgeExpiredSessions() {
  try {
    const result = await db
      .delete(sessionsTable)
      .where(lt(sessionsTable.expire, new Date()))
      .returning({ sid: sessionsTable.sid });
    if (result.length > 0) {
      logger.info({ count: result.length }, "Purged expired sessions");
    }
  } catch (err) {
    logger.error({ err }, "Failed to purge expired sessions");
  }
}

purgeExpiredSessions();
setInterval(purgeExpiredSessions, 60 * 60 * 1000);
