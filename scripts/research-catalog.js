import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";

// Reads public product facts, not editorial descriptions or store policies.
const collections = {
  "ban-phim": "ban-phim-co",
  chuot: "chuot-may-tinh",
  "tai-nghe": "tai-nghe-may-tinh",
  "ghe-gaming": "ghe-gaming",
  "tan-nhiet": "tan-nhiet-may-tinh",
  "vo-case": "case-thung-may-tinh",
  "nguon-psu": "psu-nguon-may-tinh",
  laptop: "laptop-gaming",
};
const directory = path.resolve("src/backend/database/samples");
await fs.mkdir(directory, { recursive: true });
await fs.mkdir("public/assets/catalog", { recursive: true });
function schemas(html) {
  return [
    ...html.matchAll(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
    ),
  ].flatMap((match) => {
    const data = JSON.parse(match[1]);
    return Array.isArray(data) ? data : data["@graph"] || [data];
  });
}
async function read(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error(`${response.status}: ${url}`);
  return response;
}
const rows = [];
const failures = [];
for (const [category, handle] of Object.entries(collections)) {
  try {
    const collectionUrl = `https://gearvn.com/collections/${handle}`;
    const listing = schemas(await (await read(collectionUrl)).text())
      .flatMap((s) => [s, s.mainEntity])
      .find((s) => s?.["@type"] === "ItemList");
    if (!listing) throw Error("Missing product list: " + collectionUrl);
    const candidates = listing.itemListElement
      .filter(
        (i) =>
          !/kê tay|bàn di|giá treo|microphone|micro |phụ kiện/i.test(i.name),
      )
      .slice(0, 12);
    let added = 0;
    for (const candidate of candidates) {
      if (added >= 6) break;
      try {
        const product = schemas(await (await read(candidate.url)).text()).find(
          (s) => s["@type"] === "Product",
        );
        const price = Number(product?.offers?.price);
        if (!product || !Number.isSafeInteger(price) || price <= 0) continue;
        const facts = (product.additionalProperty || [])
          .filter((f) => f.name && f.value)
          .slice(0, 7)
          .map((f) => ({
            label: String(f.name).slice(0, 100),
            value: String(f.value).slice(0, 200),
          }));
        if (facts.length < 2) continue;
        const sourceId = createHash("sha256")
          .update(candidate.url)
          .digest("hex")
          .slice(0, 24);
        const imageUrls = [
          ...new Set(
            Array.isArray(product.image) ? product.image : [product.image],
          ),
        ]
          .filter(Boolean)
          .slice(0, 2);
        const images = [];
        for (const [index, url] of imageUrls.entries()) {
          const local = `/assets/catalog/${sourceId}-${index + 1}.webp`;
          const bytes = Buffer.from(await (await read(url)).arrayBuffer());
          await sharp(bytes)
            .rotate()
            .resize(800, 800, { fit: "inside", withoutEnlargement: true })
            .webp({ quality: 85 })
            .toFile(path.join("public", local));
          images.push({ local, source: url });
        }
        if (!images.length) continue;
        rows.push({
          sourceId,
          category,
          name: product.name,
          brand: product.brand?.name || "Khác",
          price,
          facts,
          images,
          sourceUrl: candidate.url,
          collectionUrl,
          retrievedAt: new Date().toISOString().slice(0, 10),
        });
        added++;
      } catch (error) {
        failures.push({ url: candidate.url, error: error.message });
      }
    }
    console.log(JSON.stringify({ category, added }));
  } catch (error) {
    failures.push({ category, error: error.message });
  }
}
await fs.writeFile(
  path.join(directory, "researched-products.json"),
  JSON.stringify(
    {
      source: "public-product-facts-v1",
      sampleOnly: true,
      products: rows,
      failures,
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify({ products: rows.length, failures }));
