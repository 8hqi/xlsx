import { imageMime } from "./blog";

// Shared by the contact page and its API route
export const CONTACT_TOPICS = ["question", "bug", "idea", "account", "other"];

const MB = 1024 * 1024;
export const FILE_LIMITS = { count: 5, image: 5 * MB, video: 20 * MB, total: 25 * MB };

const EXTENSIONS = {
	"image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
	"video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
};
// files of the same family as MP4 that are not videos: photos (HEIC, AVIF) and sound
const NOT_VIDEO = /^(hei|hev|mif|msf|avi|M4A|M4B|crx)/;

export const isVideo = (mime) => mime.startsWith("video/");

/** The kind of a picture or video, from its first 64 bytes (what the browser says proves nothing); null for anything else. */
export function mediaMime(bytes) {
	const text = (from, to) => String.fromCharCode(...bytes.slice(from, to));
	if (text(4, 8) === "ftyp") {
		const brand = text(8, 12);
		if (NOT_VIDEO.test(brand)) return null;
		return brand === "qt  " ? "video/quicktime" : "video/mp4";
	}
	if (text(0, 4) === "\x1a\x45\xdf\xa3") return text(4, 64).includes("webm") ? "video/webm" : null;
	return imageMime(bytes);
}

/** [{ mime, size }] -> what is wrong with them (key of contact.errors), or null */
export function filesError(files) {
	if (files.length > FILE_LIMITS.count) return "fileCount";
	if (files.some((f) => !f.mime)) return "fileType";
	if (files.some((f) => isVideo(f.mime) && f.size > FILE_LIMITS.video)) return "videoSize";
	if (files.some((f) => !isVideo(f.mime) && f.size > FILE_LIMITS.image)) return "imageSize";
	return files.reduce((sum, f) => sum + f.size, 0) > FILE_LIMITS.total ? "totalSize" : null;
}

/** A name safe to store and to download, with the extension of what the file really is. */
export function fileName(name, mime) {
	const base = String(name).replace(/\.[^.]*$/, "").replace(/[\s\p{C}\\/:*?"<>|]+/gu, " ").trim();
	return `${[...base].slice(0, 80).join("") || "file"}.${EXTENSIONS[mime]}`;
}

/** Range header -> { start, end } (both included), null to send everything, false when it cannot be answered. */
export function parseRange(header, size) {
	const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
	if (!match || (!match[1] && !match[2])) return null;
	const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
	const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
	return start <= end ? { start, end } : false;
}

/** Size in MB, written for the language; never "0.0". */
export const megabytes = (bytes, lang) =>
	Math.max(0.1, bytes / MB).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
