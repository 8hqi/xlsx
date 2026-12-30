import { LANGUAGES } from "../i18n/settings";

export const POST_LANGS = LANGUAGES.map((l) => l.code);
export const POST_LIMITS = { title: 150, excerpt: 300, content: 100_000, slug: 100, translationKey: 100 };

/** "Créer un JSON, vite !" -> "creer-un-json-vite". Arabic letters are kept. */
export const slugify = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC").toLowerCase()
	.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, POST_LIMITS.slug).replace(/^-+|-+$/g, "");

/** The address of an article, in its own language: /blog/<slug> in English, /fr/blog/<slug>, /ar/blog/<slug>. */
export const postPath = (slug, lang = "en") => `${lang === "en" || !POST_LANGS.includes(lang) ? "" : `/${lang}`}/blog/${encodeURIComponent(slug)}`;

const isCover = (url) => /^\/blog-images\/[\da-f-]{36}$/.test(url) || (/^https:\/\/[^\s"'<>\\]+$/.test(url) && URL.canParse(url));

/**
 * What an admin sends -> { data } to store, or { errors: { field: code } }.
 * A slug left empty is made from the title.
 */
export function readPost(body) {
	const errors = {};
	const texts = {};
	for (const field of ["title", "excerpt", "content", "coverUrl", "slug", "translationKey"]) {
		const value = body?.[field] ?? "";
		texts[field] = typeof value === "string" ? value.replace(/\0/g, "") : "";
		if (typeof value !== "string") errors[field] = "invalid";
		else if (POST_LIMITS[field] && value.trim().length > POST_LIMITS[field]) errors[field] = "tooLong";
	}
	const title = texts.title.trim();
	const coverUrl = texts.coverUrl.trim();
	const status = body?.status === "published" ? "published" : "draft";
	if (!title) errors.title = "required";
	if (status === "published" && !texts.content.trim()) errors.content ??= "required";
	if (coverUrl && !isCover(coverUrl)) errors.coverUrl = "invalid";
	if (!POST_LANGS.includes(body?.lang)) errors.lang = "invalid";
	const slug = slugify(texts.slug.trim() || title);
	if (title && !slug) errors.slug = "invalid";
	// the versions of one article in other languages share it; written like an address
	const translationKey = slugify(texts.translationKey.trim()) || null;
	if (Object.keys(errors).length) return { errors };
	return { data: { title, slug, lang: body.lang, status, excerpt: texts.excerpt.trim(), content: texts.content, coverUrl: coverUrl || null, translationKey } };
}

/** The kind of a picture, from its first bytes: the name and the type sent by the browser prove nothing. No SVG: it can hold scripts. */
export function imageMime(bytes) {
	const starts = (...codes) => codes.every((c, i) => bytes[i] === c);
	const text = (from, to) => String.fromCharCode(...bytes.slice(from, to));
	if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
	if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
	if (/^GIF8[79]a$/.test(text(0, 6))) return "image/gif";
	if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
	return null;
}
