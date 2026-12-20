import test from "node:test";
import assert from "node:assert/strict";
import {
  tetOfferSnoozed,
  snoozeTetOffer,
  tetSnoozeDuration,
  tetSnoozeKey,
} from "../../frontend/services/tet-offer-preference.js";

test("Tet popup snooze lasts exactly three hours and does not extend on reads", () => {
  const values = new Map(),
    storage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
    now = 100000;
  assert.equal(tetOfferSnoozed(storage, now), false);
  assert.equal(snoozeTetOffer(storage, now), true);
  assert.equal(Number(values.get(tetSnoozeKey)), now + 10800000);
  assert.equal(tetOfferSnoozed(storage, now + tetSnoozeDuration - 1), true);
  assert.equal(tetOfferSnoozed(storage, now + tetSnoozeDuration), false);
  assert.equal(Number(values.get(tetSnoozeKey)), now + tetSnoozeDuration);
});
test("invalid preferences or blocked storage never prevent the popup from closing", () => {
  for (const value of ["invalid", "NaN", "Infinity", "-1", "1.5"])
    assert.equal(tetOfferSnoozed({ getItem: () => value }, 100), false);
  const storage = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("blocked");
    },
  };
  assert.equal(tetOfferSnoozed(storage), false);
  assert.equal(snoozeTetOffer(storage), false);
});
