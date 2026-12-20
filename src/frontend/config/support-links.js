// Owner-provided public contacts. Override in .env.local and restart Vite.
// An explicitly empty or invalid override disables that channel.
const env = import.meta.env || {};
const hosts = {
  messenger: ["m.me", "messenger.com", "www.messenger.com"],
  zalo: ["zalo.me", "www.zalo.me", "oa.zalo.me", "chat.zalo.me"],
};

export function supportUrl(value, platform) {
  try {
    const url = new URL((value || "").trim());
    if (
      url.protocol !== "https:" ||
      !hosts[platform]?.includes(url.hostname) ||
      url.username ||
      url.password ||
      url.port
    )
      return "";
    if (url.pathname === "/") return "";
    return url.href;
  } catch {
    return "";
  }
}

export const supportLinks = Object.freeze([
  {
    id: "messenger",
    name: "Messenger",
    url: supportUrl(
      env.VITE_SUPPORT_MESSENGER_URL ?? "https://m.me/nguyen.quang04th10",
      "messenger",
    ),
  },
  {
    id: "zalo",
    name: "Zalo",
    url: supportUrl(
      env.VITE_SUPPORT_ZALO_URL ?? "https://zalo.me/0386418013",
      "zalo",
    ),
  },
]);
