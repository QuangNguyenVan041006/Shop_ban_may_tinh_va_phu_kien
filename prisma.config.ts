import { defineConfig } from "prisma/config";
import { loadEnvironment } from "./src/backend/config/load-environment.js";
loadEnvironment();
export default defineConfig({
  schema: "src/backend/database/schema.prisma",
  migrations: {
    path: "src/backend/database/migrations",
    seed: "node src/backend/database/seed.js",
  },
  datasource: {
    url:
      process.env.DATABASE_URL ||
      "postgresql://unconfigured:unconfigured@127.0.0.1:15432/pcshop_dev",
  },
});
