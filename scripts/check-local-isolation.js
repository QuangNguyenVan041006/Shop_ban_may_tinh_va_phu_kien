import assert from "node:assert/strict";
import { compose } from "./local-stage.js";
const config = JSON.parse(
  compose(["config", "--format", "json"], { stdio: "pipe" }),
);
assert.equal(config.services.api.ports, undefined);
assert.equal(config.services.database.ports, undefined);
assert.equal(config.services.api.read_only, true);
assert.equal(
  config.services.web.ports.every((p) => p.host_ip === "127.0.0.1"),
  true,
);
const sql = `SELECT rolsuper AS superuser, rolcreatedb AS createdb, rolcreaterole AS createrole, has_schema_privilege(current_user,'public','CREATE') AS schema_create, has_table_privilege(current_user,'"_prisma_migrations"','UPDATE') AS migration_write FROM pg_roles WHERE rolname=current_user`;
const code = `import fs from 'node:fs';
import {getConfig} from './src/backend/config/env.js';
import {createDatabase} from './src/backend/database/client.js';
const db=createDatabase(getConfig().DATABASE_URL);
try{const rows=await db.$queryRawUnsafe(${JSON.stringify(sql)});
let readOnly=false;try{fs.writeFileSync('/app/.permission-proof','test');fs.unlinkSync('/app/.permission-proof');}catch(e){readOnly=e.code==='EROFS'||e.code==='EACCES';}
console.log(JSON.stringify({role:rows[0],uid:process.getuid(),readOnly,envInImage:fs.existsSync('/app/src/backend/.env')}));}finally{await db.$disconnect();}`;
const result = JSON.parse(
  compose(["exec", "-T", "api", "node", "--input-type=module"], {
    stdio: "pipe",
    input: code,
  }).trim(),
);
for (const value of Object.values(result.role)) assert.equal(value, false);
assert.notEqual(result.uid, 0);
assert.equal(result.readOnly, true);
assert.equal(result.envInImage, false);
console.log(
  "Local isolation passed: loopback-only web, private API/database, non-root read-only API, restricted DB role and no backend .env in image.",
);
