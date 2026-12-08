import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["id", "en", "pl", "de", "es", "fr"],
  defaultLocale: "id",
  localePrefix: "never",
});
