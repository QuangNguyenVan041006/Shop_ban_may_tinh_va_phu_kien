import { randomBytes } from "node:crypto";
import fs from "node:fs";
const file = new URL("../src/backend/.env", import.meta.url);
if (fs.existsSync(file)) {
  console.log("Backend .env already exists; kept unchanged.");
} else {
  const password = randomBytes(24).toString("hex"),
    secret = randomBytes(48).toString("base64url");
  fs.writeFileSync(
    file,
    `NODE_ENV=development\nHOST=127.0.0.1\nPORT=3001\nAPP_ORIGIN=http://localhost:5173\nCORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173\nPOSTGRES_DB=pcshop_dev\nPOSTGRES_USER=pcshop_dev\nPOSTGRES_PASSWORD=${password}\nPOSTGRES_PORT=15432\nDATABASE_URL=postgresql://pcshop_dev:${password}@127.0.0.1:15432/pcshop_dev\nTEST_DATABASE_URL=postgresql://pcshop_dev:${password}@127.0.0.1:15432/pcshop_test\nSESSION_SECRET=${secret}\nLOG_LEVEL=info\n`.replaceAll(
      "\\n",
      "\n",
    ),
    { mode: 0o600 },
  );
  console.log(
    "Created ignored backend .env with randomly generated local credentials; values are not printed.",
  );
}
