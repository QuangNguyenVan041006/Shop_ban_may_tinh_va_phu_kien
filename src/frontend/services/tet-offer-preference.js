export const tetSnoozeKey = "pcshop:tet-offer:snooze-until:v1";
export const tetSnoozeDuration = 3 * 60 * 60 * 1000;

export function tetOfferSnoozed(storage, now = Date.now()) {
  try {
    const until = Number(
      (storage ?? globalThis.localStorage).getItem(tetSnoozeKey),
    );
    return Number.isSafeInteger(until) && until > now;
  } catch {
    return false;
  }
}
export function snoozeTetOffer(storage, now = Date.now()) {
  try {
    (storage ?? globalThis.localStorage).setItem(
      tetSnoozeKey,
      String(now + tetSnoozeDuration),
    );
    return true;
  } catch {
    return false;
  }
}
