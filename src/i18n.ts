import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { TRANSLATIONS_BY_LOCALE } from "./locales/translations";

export const SUPPORTED_UI_LANGUAGES = ["en"] as const;
export type UiLanguage = (typeof SUPPORTED_UI_LANGUAGES)[number];

export function normalizeUiLanguage(_language: string | null | undefined): UiLanguage {
  return "en";
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: TRANSLATIONS_BY_LOCALE.en },
  },
  lng: "en",
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
  returnEmptyString: true,
  returnNull: false,
});

export default i18n;
