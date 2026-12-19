import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import {
  assertLocalDemoEnvironment,
  demoAccounts,
  demoPassword,
  seedDemoAccounts,
} from "../src/backend/database/demo-accounts.js";

const config = getConfig();
assertLocalDemoEnvironment(config);
if (!process.argv.includes("--apply")) {
  console.table(demoAccounts.map(({ email, role }) => ({ email, role })));
  console.log("Public LOCAL DEMO password: " + demoPassword);
  console.log(
    "Preview only. Run npm run accounts:demo -- --apply to create missing accounts; existing accounts are never changed.",
  );
} else {
  const db = createDatabase(config.DATABASE_URL);
  try {
    const results = await seedDemoAccounts(db, config);
    console.table(results);
    console.log(
      JSON.stringify({
        created: results.filter((r) => r.created).length,
        skipped: results.filter((r) => !r.created).length,
        existingAccountsPreserved: true,
      }),
    );
    if (results.some((r) => !r.ready)) {
      console.error(
        "Some existing demo email addresses have different credentials, roles or status. They were preserved; the published login may not work for those addresses.",
      );
      process.exitCode = 1;
    }
  } finally {
    await db.$disconnect();
  }
}
