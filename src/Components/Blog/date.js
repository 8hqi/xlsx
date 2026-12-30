/** The same text on the server and in the browser, whatever their time zones. */
export const formatDay = (iso, lang) =>
	new Date(iso).toLocaleDateString(lang === "ar" ? "ar-MA" : lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
