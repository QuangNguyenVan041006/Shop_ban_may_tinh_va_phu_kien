import fs from "node:fs";
import path from "node:path";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  timingSafeEqual,
  randomBytes,
} from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import {
  stageRoot,
  stageEnv,
  workspace,
  compose,
  readEnv,
  writeEnv,
} from "./local-stage.js";
const root = path.join(workspace, ".backend-data/local-backups"),
  key = Buffer.from(
    fs.readFileSync(path.join(stageRoot, "backup-key"), "utf8").trim(),
    "hex",
  );
if (key.length !== 32) throw Error("Invalid local backup key.");
function docker(args, envFile = stageEnv) {
  const child = spawn(
    "docker",
    [
      "compose",
      "--env-file",
      envFile,
      "-f",
      path.join(workspace, "deploy/compose.local.yaml"),
      ...args,
    ],
    { cwd: workspace, stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
  );
  child.stderr.resume();
  const done = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(Error("Backup container command failed.")),
    );
  });
  return { child, done };
}
async function hash(file) {
  const h = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}
async function encrypt(input, file) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from("pcshop-local-backup-v1:" + path.basename(file)));
  await pipeline(
    input,
    cipher,
    fs.createWriteStream(file, { flags: "wx", mode: 0o600 }),
  );
  return {
    iv: iv.toString("hex"),
    tag: cipher.getAuthTag().toString("hex"),
    sha256: await hash(file),
  };
}
async function decrypt(file, record, target) {
  if ((await hash(file)) !== record.sha256)
    throw Error("Backup checksum mismatch.");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(record.iv, "hex"),
  );
  cipher.setAAD(Buffer.from("pcshop-local-backup-v1:" + path.basename(file)));
  cipher.setAuthTag(Buffer.from(record.tag, "hex"));
  await pipeline(
    fs.createReadStream(file),
    cipher,
    fs.createWriteStream(target, { flags: "wx", mode: 0o600 }),
  );
}
function snapshot(envFile = stageEnv) {
  return JSON.parse(
    compose(
      [
        "run",
        "--rm",
        "--no-deps",
        "-T",
        "api",
        "node",
        "scripts/ops/snapshot.js",
      ],
      { envFile, stdio: "pipe" },
    ).trim(),
  );
}
const revoke = (envFile) =>
  compose(
    [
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
    ],
    { envFile, stdio: "pipe" },
  );
async function backup() {
  fs.mkdirSync(root, { recursive: true });
  const name = new Date().toISOString().replace(/[^0-9]/g, ""),
    dir = path.join(root, name);
  fs.mkdirSync(dir, { mode: 0o700 });
  const env = readEnv(),
    manifest = {
      version: 1,
      createdAt: new Date().toISOString(),
      environment: { ...env, SECRETS_DIR: undefined },
      artifacts: {},
    };
  compose(["stop", "api"]);
  try {
    manifest.snapshot = snapshot();
    const dump = docker([
      "exec",
      "-T",
      "database",
      "pg_dump",
      "-U",
      "pcshop_owner",
      "-d",
      "pcshop",
      "-Fc",
      "--no-owner",
      "--no-acl",
    ]);
    dump.child.stdin.end();
    const dumpWork = encrypt(dump.child.stdout, path.join(dir, "database.enc"));
    [manifest.artifacts.database] = await Promise.all([dumpWork, dump.done]);
    const media = docker([
      "run",
      "--rm",
      "--no-deps",
      "-T",
      "--entrypoint",
      "tar",
      "api",
      "-C",
      "/data/media",
      "-cf",
      "-",
      ".",
    ]);
    media.child.stdin.end();
    [manifest.artifacts.media] = await Promise.all([
      encrypt(media.child.stdout, path.join(dir, "media.enc")),
      media.done,
    ]);
    const secrets = {};
    for (const entry of fs.readdirSync(env.SECRETS_DIR)) {
      if (!/^[a-z-]+$/.test(entry)) throw Error("Unexpected secret filename");
      secrets[entry] = fs.readFileSync(
        path.join(env.SECRETS_DIR, entry),
        "utf8",
      );
    }
    manifest.artifacts.secrets = await encrypt(
      Readable.from(Buffer.from(JSON.stringify(secrets))),
      path.join(dir, "secrets.enc"),
    );
    manifest.signature = createHmac("sha256", key)
      .update(JSON.stringify(manifest))
      .digest("hex");
    fs.writeFileSync(
      path.join(dir, "manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
      { mode: 0o600 },
    );
    fs.writeFileSync(path.join(root, "latest"), name + "\n", { mode: 0o600 });
    console.log(
      "Encrypted local backup complete: " +
        name +
        " (database, media and environment secrets). Keep backup-key separately.",
    );
  } finally {
    compose(["up", "-d", "--wait", "api"]);
  }
}
async function restore() {
  const name =
    process.argv[3] ||
    fs.readFileSync(path.join(root, "latest"), "utf8").trim();
  if (!/^\d{17}$/.test(name))
    throw Error("Use a backup ID generated by this tool.");
  const dir = path.join(root, name),
    manifest = JSON.parse(
      fs.readFileSync(path.join(dir, "manifest.json"), "utf8"),
    );
  if (manifest.version !== 1) throw Error("Unsupported backup format");
  const { signature, ...signed } = manifest;
  const expected = createHmac("sha256", key)
    .update(JSON.stringify(signed))
    .digest();
  if (
    !/^[a-f0-9]{64}$/.test(signature || "") ||
    !timingSafeEqual(Buffer.from(signature, "hex"), expected)
  )
    throw Error("Backup manifest authentication failed.");
  const proof = path.join(
    workspace,
    ".backend-data/local-restore-" + Date.now(),
  );
  fs.mkdirSync(proof, { recursive: true, mode: 0o700 });
  const secretsDir = path.join(proof, "secrets");
  fs.mkdirSync(secretsDir, { mode: 0o700 });
  const envFile = path.join(proof, "compose.env");
  const temporary = ["database", "media", "secrets"].map((kind) =>
    path.join(proof, kind + ".plain"),
  );
  try {
    for (let i = 0; i < temporary.length; i++) {
      const kind = ["database", "media", "secrets"][i];
      await decrypt(
        path.join(dir, kind + ".enc"),
        manifest.artifacts[kind],
        temporary[i],
      );
    }
    const secrets = JSON.parse(fs.readFileSync(temporary[2], "utf8"));
    for (const [name, value] of Object.entries(secrets)) {
      if (!/^[a-z-]+$/.test(name) || typeof value !== "string")
        throw Error("Invalid secret entry");
      fs.writeFileSync(path.join(secretsDir, name), value, {
        mode: 0o600,
        flag: "wx",
      });
    }
    writeEnv(envFile, {
      ...manifest.environment,
      COMPOSE_PROJECT_NAME: "pcshop-restore-" + Date.now(),
      SECRETS_DIR: secretsDir,
      APP_ORIGIN: "https://localhost:18443",
      HTTPS_PORT: 18443,
      SHOP_CHECKOUT_ENABLED: false,
    });
    compose(["up", "-d", "--wait", "database"], { envFile });
    const pg = docker(
      [
        "exec",
        "-T",
        "database",
        "pg_restore",
        "-U",
        "pcshop_owner",
        "-d",
        "pcshop",
        "--exit-on-error",
        "--no-owner",
        "--no-acl",
      ],
      envFile,
    );
    pg.child.stdout.resume();
    await Promise.all([
      pipeline(fs.createReadStream(temporary[0]), pg.child.stdin),
      pg.done,
    ]);
    revoke(envFile);
    const tar = docker(
      [
        "run",
        "--rm",
        "--no-deps",
        "-T",
        "--entrypoint",
        "tar",
        "api",
        "-C",
        "/data/media",
        "-xf",
        "-",
      ],
      envFile,
    );
    tar.child.stdout.resume();
    await Promise.all([
      pipeline(fs.createReadStream(temporary[1]), tar.child.stdin),
      tar.done,
    ]);
    const restored = snapshot(envFile);
    if (!isDeepStrictEqual(restored, manifest.snapshot))
      throw Error(
        "Restored counts/media/encryption checks differ from snapshot.",
      );
    compose(["up", "-d", "--wait", "api", "web"], { envFile });
    fs.writeFileSync(
      path.join(proof, "proof.json"),
      JSON.stringify(
        {
          status: "passed",
          backupId: name,
          checkedAt: new Date().toISOString(),
          snapshot: restored,
        },
        null,
        2,
      ) + "\n",
    );
    fs.writeFileSync(path.join(root, "latest-restore"), envFile + "\n");
    console.log(
      "Restore rehearsal passed in a separate project on https://localhost:18443. Source database/volumes untouched. Proof: " +
        path.relative(workspace, path.join(proof, "proof.json")),
    );
  } finally {
    for (const file of temporary) if (fs.existsSync(file)) fs.unlinkSync(file);
  }
}
try {
  if (process.argv[2] === "backup") await backup();
  else if (process.argv[2] === "restore") await restore();
  else
    throw Error(
      "Use backup | restore [backup-id]. Restore always creates a new isolated local project.",
    );
} catch (e) {
  console.error("Local backup/restore failed: " + e.message);
  process.exitCode = 1;
}
