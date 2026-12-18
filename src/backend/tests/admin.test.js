import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { sanitizeImage } from "../services/upload-service.js";
test("uploads are decoded, bounded and rewritten to metadata-free WebP instead of trusting filenames", async () => {
  const png = await sharp({
      create: { width: 8, height: 5, channels: 3, background: "#ff6600" },
    })
      .png()
      .toBuffer(),
    out = await sanitizeImage(
      Buffer.concat([png, Buffer.from("<script>bad</script>")]),
      "image/png",
    );
  assert.equal(out.mime, "image/webp");
  assert.equal(out.width, 8);
  assert.equal((await sharp(out.buffer).metadata()).format, "webp");
  assert.equal(out.buffer.includes(Buffer.from("<script>")), false);
  await assert.rejects(
    () => sanitizeImage(png, "image/jpeg"),
    (e) => e.status === 415,
  );
  await assert.rejects(
    () =>
      sanitizeImage(
        Buffer.from('<svg onload="alert(1)"></svg>'),
        "image/svg+xml",
      ),
    (e) => e.status === 415,
  );
  await assert.rejects(
    () => sanitizeImage(Buffer.from("not an image"), "image/png"),
    (e) => e.status === 422,
  );
});
test("upload rejects oversized bodies and decompression pixel bombs", async () => {
  await assert.rejects(
    () => sanitizeImage(Buffer.alloc(5 * 1024 * 1024 + 1), "image/png"),
    (e) => e.status === 413,
  );
  const png = await sharp({
    create: { width: 5000, height: 4000, channels: 3, background: "#000000" },
  })
    .png()
    .toBuffer();
  await assert.rejects(
    () => sanitizeImage(png, "image/png"),
    (e) => e.status === 422,
  );
});
