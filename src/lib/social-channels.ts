export const SOCIAL_CHAT_CHANNELS = [
  {
    id: "line",
    href: "https://lin.ee/ytiGk2H",
    brandBg: "#06C755",
    recommended: true,
    handle: "@casesini · lin.ee/ytiGk2H",
  },
  {
    id: "facebook",
    href: "https://www.facebook.com/casesini",
    brandBg: "#1877F2",
    recommended: false,
    handle: "fb.com/casesini",
  },
  {
    id: "whatsapp",
    href: "https://wa.me/66869837655",
    brandBg: "#25D366",
    recommended: false,
    handle: "+66 86 983 7655",
  },
] as const;

export type SocialChatChannelId = (typeof SOCIAL_CHAT_CHANNELS)[number]["id"];
