import fs from "node:fs";
import { gzipSync } from "node:zlib";
import { parse } from "dotenv";
const env = fs.existsSync("src/backend/.env")
  ? parse(fs.readFileSync("src/backend/.env"))
  : {};
const secrets = Object.entries(env)
  .filter(
    ([k, v]) => /SECRET|PASSWORD|TOKEN|DATABASE_URL/.test(k) && v.length >= 12,
  )
  .map(([, v]) => v);
const files = fs
    .readdirSync("dist/assets")
    .filter((f) => /\.(js|css)$/.test(f)),
  report = [];
for (const file of files) {
  const body = fs.readFileSync("dist/assets/" + file),
    text = body.toString("utf8"),
    gzip = gzipSync(body).length;
  if (secrets.some((s) => text.includes(s)))
    throw Error("Backend credential leaked into bundle: " + file);
  if (/mock-catalog|development-notice/.test(file))
    throw Error("Unexpected mock asset");
  if (file.endsWith(".js") && gzip > 200 * 1024)
    throw Error("Chunk exceeds 200 KiB gzip: " + file);
  if (/^index-.*\.js$/.test(file) && gzip > 100 * 1024)
    throw Error("Main bundle exceeds 100 KiB gzip");
  report.push({ file, gzipBytes: gzip });
}
console.log(
  JSON.stringify(
    {
      status: "passed",
      budgets: { mainGzipKiB: 100, chunkGzipKiB: 200 },
      assets: report,
    },
    null,
    2,
  ),
);
