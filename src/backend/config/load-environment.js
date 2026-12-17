import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../../", import.meta.url));
export function loadEnvironment() {
  dotenv.config({
    path: [root + "src/backend/.env", root + ".env"],
    quiet: true,
  });
}
