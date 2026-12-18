import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
const config = getConfig(),
  db = createDatabase(config.DATABASE_URL);
try {
  const now = new Date();
  const results = await db.$transaction([
    db.rateLimitBucket.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.accountToken.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.orderChallenge.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
  console.log(
    JSON.stringify({
      expiredRateLimitBuckets: results[0].count,
      expiredSessions: results[1].count,
      expiredAccountTokens: results[2].count,
      expiredOrderChallenges: results[3].count,
    }),
  );
} catch (error) {
  console.error("Cleanup failed: " + (error.code || error.name));
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
