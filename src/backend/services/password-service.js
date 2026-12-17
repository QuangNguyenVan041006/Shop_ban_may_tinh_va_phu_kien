import {
  scrypt as nativeScrypt,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(nativeScrypt);
const params = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export async function hashPassword(password) {
  const salt = randomBytes(16),
    key = await scrypt(password, salt, 64, params);
  return [
    "scrypt",
    "32768",
    "8",
    "1",
    salt.toString("hex"),
    key.toString("hex"),
  ].join("$");
}
export async function verifyPassword(password, encoded) {
  const parts = encoded?.split("$");
  if (
    !parts ||
    parts.length !== 6 ||
    parts[0] !== "scrypt" ||
    parts.slice(1, 4).join(",") !== "32768,8,1" ||
    !/^[a-f0-9]{32}$/.test(parts[4]) ||
    !/^[a-f0-9]{128}$/.test(parts[5])
  )
    return false;
  const actual = await scrypt(
    password,
    Buffer.from(parts[4], "hex"),
    64,
    params,
  );
  return timingSafeEqual(actual, Buffer.from(parts[5], "hex"));
}
