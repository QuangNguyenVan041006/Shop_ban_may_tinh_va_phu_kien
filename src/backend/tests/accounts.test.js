import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sealNotification,
  openNotification,
} from "../services/notification-service.js";
test("notification encryption roundtrips without plaintext and rejects tampering or wrong key", () => {
  const payload = {
      to: "test@example.test",
      url: "https://store.test/#/reset-password?token=secret",
    },
    secret = "a".repeat(64),
    sealed = sealNotification(payload, secret);
  assert.deepEqual(openNotification(sealed, secret), payload);
  assert.equal(JSON.stringify(sealed).includes("secret"), false);
  assert.notEqual(sealNotification(payload, secret).data, sealed.data);
  assert.throws(() => openNotification(sealed, "b".repeat(64)));
  assert.throws(() =>
    openNotification(
      { ...sealed, tag: Buffer.alloc(16).toString("base64") },
      secret,
    ),
  );
});
