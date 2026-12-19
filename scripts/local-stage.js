import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export const workspace = path.resolve(
  fileURLToPath(new URL("..", import.meta.url)),
);
export const stageRoot = path.join(workspace, ".backend-data/local-stage");
export const stageEnv = path.join(stageRoot, "compose.env");
export function compose(
  args,
  { envFile = stageEnv, stdio = "inherit", input } = {},
) {
  const r = spawnSync(
    "docker",
    [
      "compose",
      "--env-file",
      envFile,
      "-f",
      path.join(workspace, "deploy/compose.local.yaml"),
      ...args,
    ],
    {
      cwd: workspace,
      stdio,
      input,
      encoding: stdio === "pipe" ? "utf8" : undefined,
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  if (r.status !== 0)
    throw Error(
      "Local compose failed (" +
        args[0] +
        "). Check Docker output; secrets are not printed.",
    );
  return r.stdout;
}
export function writeEnv(file, values) {
  fs.writeFileSync(
    file,
    Object.entries(values)
      .map(([k, v]) => k + "=" + String(v).replaceAll("\\", "/"))
      .join("\n") + "\n",
    { mode: 0o600 },
  );
}
export function readEnv(file = stageEnv) {
  return Object.fromEntries(
    fs
      .readFileSync(file, "utf8")
      .trim()
      .split(/\r?\n/)
      .map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at), line.slice(at + 1)];
      }),
  );
}
function setup() {
  fs.mkdirSync(stageRoot, { recursive: true });
  if (fs.existsSync(stageEnv)) {
    console.log(
      "Local staging already configured; existing secrets were preserved.",
    );
    return;
  }
  const secretDir = path.join(stageRoot, "secrets");
  fs.mkdirSync(secretDir, { recursive: true });
  const owner = randomBytes(32).toString("hex"),
    app = randomBytes(32).toString("hex");
  const values = {
    "database-password": owner,
    "app-db-password": app,
    "migration-url":
      "postgresql://pcshop_owner:" + owner + "@database:5432/pcshop",
    "database-url": "postgresql://pcshop_app:" + app + "@database:5432/pcshop",
    "session-secret": randomBytes(64).toString("hex"),
    "ops-token": randomBytes(32).toString("hex"),
    "acceptance-password": randomBytes(24).toString("hex"),
  };
  for (const [name, value] of Object.entries(values))
    fs.writeFileSync(path.join(secretDir, name), value + "\n", {
      mode: 0o600,
      flag: "wx",
    });
  fs.writeFileSync(
    path.join(stageRoot, "backup-key"),
    randomBytes(32).toString("hex") + "\n",
    { mode: 0o600, flag: "wx" },
  );
  writeEnv(stageEnv, {
    COMPOSE_PROJECT_NAME: "pcshop-phase10-local",
    SECRETS_DIR: secretDir,
    IMAGE_PREFIX: "pcshop-local",
    RELEASE_TAG: "local-" + Date.now(),
    APP_ORIGIN: "https://localhost:8443",
    HTTPS_PORT: 8443,
    SHOP_CHECKOUT_ENABLED: false,
  });
  console.log(
    "Local-only staging configured on https://localhost:8443. Random credentials saved in ignored files; no credentials printed.",
  );
}
async function main() {
  const command = process.argv[2];
  if (command === "setup") return setup();
  if (!fs.existsSync(stageEnv))
    throw Error("Run npm run local:stage -- setup first.");
  if (command === "build") return compose(["--profile", "tools", "build"]);
  if (command === "up") {
    compose(["up", "-d", "--wait", "database"]);
    compose(["run", "--rm", "migrate"]);
    compose([
      "exec",
      "-T",
      "database",
      "psql",
      "-U",
      "pcshop_owner",
      "-d",
      "pcshop",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      'REVOKE ALL ON TABLE "_prisma_migrations" FROM pcshop_app',
    ]);
    return compose(["up", "-d", "--wait", "api", "web"]);
  }
  if (command === "fixtures") {
    compose([
      "run",
      "--rm",
      "migrate",
      "node",
      "scripts/local-stage-fixtures.js",
    ]);
    const env = readEnv();
    env.SHOP_CHECKOUT_ENABLED = "true";
    writeEnv(stageEnv, env);
    return compose(["up", "-d", "--wait", "api", "web"]);
  }
  if (command === "monitor")
    return compose(["exec", "-T", "api", "node", "scripts/ops/probe.js"]);
  if (command === "stop") return compose(["stop"]);
  if (command === "status") return compose(["ps"]);
  throw Error(
    "Use setup | build | up | fixtures | status | stop. No public hosting is configured.",
  );
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
