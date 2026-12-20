import { test as base, expect } from "@playwright/test";

// Non-campaign tests represent a visitor who opted out of the marketing popup.
// Campaign behavior itself is tested separately using the unmodified browser fixture.
export const test = base.extend({
  context: async ({ context }, provideContext) => {
    await context.addInitScript(() => {
      localStorage.setItem(
        "pcshop:tet-offer:snooze-until:v1",
        String(Date.now() + 3 * 60 * 60 * 1000),
      );
    });
    await provideContext(context);
  },
});
export { expect };
