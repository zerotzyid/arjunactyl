import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import { routing } from "./routing";

type MessageObject = Record<string, unknown>;

function deepMerge(base: MessageObject, override: MessageObject): MessageObject {
  const result: MessageObject = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      result[key] &&
      typeof result[key] === "object" &&
      !Array.isArray(result[key])
    ) {
      result[key] = deepMerge(result[key] as MessageObject, value as MessageObject);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const rawLocale = cookieStore.get("NEXT_LOCALE")?.value ?? routing.defaultLocale;
  const locale = (routing.locales as readonly string[]).includes(rawLocale)
    ? rawLocale
    : routing.defaultLocale;

  const fallbackMessages = (await import("../../messages/en.json")).default as MessageObject;
  const localeMessages =
    locale === "en"
      ? fallbackMessages
      : deepMerge(
          fallbackMessages,
          (await import(`../../messages/${locale}.json`)).default as MessageObject,
        );

  return {
    locale,
    timeZone: "Asia/Jakarta",
    messages: localeMessages,
  };
});
