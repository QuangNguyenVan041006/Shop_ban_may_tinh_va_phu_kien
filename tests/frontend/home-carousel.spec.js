import { test, expect } from "./fixtures.js";

async function openCarousel(page, custom = false) {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me"))
      return route.fulfill({
        status: 401,
        json: { error: { message: "Login required" } },
      });
    if (path.endsWith("/storefront"))
      return route.fulfill({
        json: {
          data: {
            banners: custom
              ? [
                  {
                    id: "custom",
                    slot: "hero",
                    title: "Custom banner",
                    image: "/assets/hero-gaming-scene.webp",
                    target: "/catalog?category=cpu",
                  },
                ]
              : [
                  {
                    id: "hero",
                    slot: "hero",
                    image: "/assets/development-hero.svg",
                    target: "/catalog",
                  },
                  ...[1, 2, 3].map((id) => ({
                    id,
                    slot: "promo",
                    image: "/assets/development-catalog.svg",
                    target: "/catalog",
                  })),
                ],
            deals: [],
            sections: [],
            featuredCategories: [],
          },
        },
      });
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto("/");
  await expect(page.locator(".showcase-carousel")).toBeVisible();
  await page.mouse.move(0, 0);
}

test("five slides autoplay, arrows wrap and removed controls stay absent", async ({
  page,
}) => {
  await openCarousel(page);
  const active = page.locator(".showcase-slide.is-active");
  await expect(page.locator(".showcase-slide")).toHaveCount(5);
  await expect(page.locator(".showcase-tabs button")).toHaveCount(5);
  await expect(
    page.locator(".showcase-progress,.showcase-pagination"),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Tạm dừng|Tiếp tục tự chuyển/ }),
  ).toHaveCount(0);
  await expect(active).toHaveClass(/gaming/);
  await expect(active).toHaveClass(/laptop/, { timeout: 7000 });
  for (const theme of ["gear", "components", "display", "gaming"]) {
    await page.getByRole("button", { name: "Banner sau", exact: true }).click();
    await expect(active).toHaveClass(new RegExp(theme));
  }
  await page.getByRole("button", { name: "Banner trước", exact: true }).click();
  await expect(active).toHaveClass(/display/);
  await page.mouse.move(0, 0);
  await expect(active).toHaveClass(/gaming/, { timeout: 7000 });
});

test("reduced motion preserves manual controls and layout fits the viewport", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openCarousel(page);
  await page.waitForTimeout(5300);
  await expect(page.locator(".showcase-slide.is-active")).toHaveClass(/gaming/);
  await page.getByRole("button", { name: "Banner sau", exact: true }).click();
  await expect(page.locator(".showcase-slide.is-active")).toHaveClass(/laptop/);
  await expect(
    page.locator(".showcase-slide.is-active .showcase-primary"),
  ).toHaveAttribute("href", /category=laptop/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    await page
      .locator(".showcase-product")
      .evaluateAll((images) =>
        images.every((image) => image.complete && image.naturalWidth > 0),
      ),
  ).toBe(true);
  await page
    .locator(".hero")
    .screenshot({ path: testInfo.outputPath("carousel.png") });
  await page.locator(".showcase-stage").dispatchEvent("touchstart", {
    touches: [{ identifier: 1, clientX: 280, clientY: 400 }],
  });
  await page.locator(".showcase-stage").dispatchEvent("touchend", {
    changedTouches: [{ identifier: 1, clientX: 80, clientY: 405 }],
  });
  await expect(page.locator(".showcase-slide.is-active")).toHaveClass(/gear/);
});

test("store-configured artwork and destination remain intact", async ({
  page,
}) => {
  await openCarousel(page, true);
  await expect(page.locator(".showcase-custom-link")).toHaveAttribute(
    "href",
    /category=cpu/,
  );
  await expect(page.getByAltText("Custom banner")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Banner sau", exact: true }),
  ).toHaveCount(0);
});

test("hover pauses autoplay until the pointer leaves", async ({ page }) => {
  await openCarousel(page);
  await page.locator(".showcase-copy").first().hover();
  await page.waitForTimeout(5300);
  await expect(page.locator(".showcase-slide.is-active")).toHaveClass(/gaming/);
  await page.mouse.move(0, 0);
  await expect(page.locator(".showcase-slide.is-active")).toHaveClass(
    /laptop/,
    { timeout: 7000 },
  );
});
