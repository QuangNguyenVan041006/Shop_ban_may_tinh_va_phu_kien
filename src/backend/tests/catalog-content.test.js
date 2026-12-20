import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import {
  productFacts,
  productDescription,
  referenceBrand,
  researchedProducts,
} from "../../../scripts/catalog-content.js";

test("technical facts preserve values containing colons and component names", () => {
  assert.deepEqual(
    productFacts(["Tỉ lệ: 16:9", "CPU Intel Core i5-14400F", "", null]),
    [
      { label: "Tỉ lệ", value: "16:9" },
      { label: "CPU", value: "Intel Core i5-14400F" },
    ],
  );
  assert.equal(
    referenceBrand({ brand: "TTG", name: "RAM HIKSEMI FUTURE 16GB" }),
    "HIKSEMI",
  );
});

test("description omits empty highlights and unverified source attribution", () => {
  const text = productDescription({
    name: "Chuột mẫu",
    categorySlug: "chuot",
    facts: [],
  });
  assert.ok(text.includes("## Tổng quan"));
  assert.ok(!text.includes("## Đặc điểm nổi bật"));
  assert.ok(!text.includes("## Nguồn tham khảo"));
  assert.ok(!text.includes("36 tháng"));
  const sourced = productDescription({
    categorySlug: "cpu",
    facts: [{ label: "Socket", value: "AM5" }],
    sourceUrl: "https://example.com/product",
  });
  assert.ok(sourced.includes("- Socket: AM5"));
  assert.ok(sourced.includes("https://example.com/product"));
});

test("researched catalog contains distinct models, valid facts and local photographs", () => {
  const rows = researchedProducts();
  assert.equal(rows.length, 48);
  assert.equal(new Set(rows.map((r) => r.sourceUrl)).size, rows.length);
  const pictures = new Set();
  for (const row of rows) {
    assert.ok(Number.isSafeInteger(row.price) && row.price > 0);
    assert.ok(row.facts.length >= 2 && row.facts.length <= 7);
    assert.ok(row.sourceUrl.startsWith("https://gearvn.com/products/"));
    for (const image of row.images) {
      assert.match(image.local, /^\/assets\/catalog\/[a-f0-9]{24}-[12]\.webp$/);
      const bytes = fs.readFileSync(
        new URL("../../../public" + image.local, import.meta.url),
      );
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
      if (image === row.images[0])
        pictures.add(createHash("sha256").update(bytes).digest("hex"));
    }
  }
  assert.ok(
    pictures.size >= 45,
    "Different model photographs must replace shared category placeholders",
  );
});
