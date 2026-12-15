// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },
  modules: ["@nuxtjs/tailwindcss", "@nuxt/image", "@nuxt/icon"],
  router: {
    options: {
      scrollBehaviorType: "smooth",
    },
  },
  nitro: {
    preset: "cloudflare-pages",
    experimental: {
      websocket: true,
    },
    cloudflare: {
      nodeCompat: true,
    },
    alias: {
      kerberos: "unenv/runtime/mock/noop",
    },
    storage: {
      kv: {
        driver: "cloudflare-kv-binding",
        binding: "PUSH_KV",
      },
    },
    devStorage: {
      kv: {
        driver: "memory",
      },
    },
  },
  runtimeConfig: {
    vapidPrivateKey: process.env.NUXT_VAPID_PRIVATE_KEY || "",
    vapidSubject: process.env.NUXT_VAPID_SUBJECT || "",
    cronSecret: process.env.NUXT_CRON_SECRET || "",
    public: {
      vapidPublicKey: process.env.NUXT_PUBLIC_VAPID_KEY || "",
    },
  },
});
