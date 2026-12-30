"use client";

import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { baseLanguage } from "@/i18n/settings";
import { localePath, splitLocale } from "./locales";

/** In the browser: the address of a page in the language being shown (/fr/compare for French). */
export function useLocalePath() {
	const { i18n } = useTranslation();
	const lang = baseLanguage(i18n.resolvedLanguage);
	return (path) => localePath(path, lang);
}

/** The route of the current page, without its language prefix: "/fr/compare" -> "/compare". */
export function useRoutePath() {
	return splitLocale(usePathname()).path;
}
