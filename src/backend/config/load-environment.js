import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
const root = fileURLToPath(new URL("../../../", import.meta.url));
export function loadEnvironment() {
  for (const name of [
    "DATABASE_URL",
    "SESSION_SECRET",
    "OPS_TOKEN",
    "ADMIN_PASSWORD",
    "VTP_TOKEN",
    "VTP_WEBHOOK_SECRET",
  ]) {
    if (!process.env[name + "_FILE"]) continue;
    try {
      const value = readFileSync(process.env[name + "_FILE"], "utf8").trim();
      if (!value || value.length > 4096) throw Error();
      process.env[name] = value;
    } catch {
      throw Error("Invalid secret file: " + name + "_FILE");
    }
  }
  dotenv.config({
    path: [root + "src/backend/.env", root + ".env"],
    quiet: true,
  });
}
