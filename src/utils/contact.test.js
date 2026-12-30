import { FILE_LIMITS, fileName, filesError, mediaMime, parseRange } from "./contact";

const bytes = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

test("the first bytes tell what a file is", () => {
	expect(mediaMime(bytes("\0\0\0\x20ftypisom\0\0"))).toBe("video/mp4");
	expect(mediaMime(bytes("\0\0\0\x14ftypqt  \0\0"))).toBe("video/quicktime");
	expect(mediaMime(bytes("\x1a\x45\xdf\xa3\x9f\x42\x82\x84webm"))).toBe("video/webm");
	expect(mediaMime(bytes("\xff\xd8\xff\xe0"))).toBe("image/jpeg");
	for (const other of ["", "\0\0\0\x18ftypheic", "\0\0\0\x18ftypM4A ", "\x1a\x45\xdf\xa3 matroska", "<svg xmlns=''>", "<html>", "%PDF-1.7", "MZ"]) expect(mediaMime(bytes(other))).toBeNull();
});

test("files over the limits are refused", () => {
	const image = { mime: "image/png", size: 10 }, video = { mime: "video/mp4", size: FILE_LIMITS.video };
	expect(filesError([])).toBeNull();
	expect(filesError([image, video])).toBeNull();
	expect(filesError(Array(6).fill(image))).toBe("fileCount");
	expect(filesError([{ mime: null, size: 1 }])).toBe("fileType");
	expect(filesError([{ ...video, size: video.size + 1 }])).toBe("videoSize");
	expect(filesError([{ ...image, size: FILE_LIMITS.image + 1 }])).toBe("imageSize");
	expect(filesError([video, video])).toBe("totalSize");
});

test("names are made safe and get the real extension", () => {
	expect(fileName("écran 1.exe", "image/png")).toBe("écran 1.png");
	expect(fileName("../../etc\r\nX: 1\0.mov", "video/quicktime")).toBe(".. .. etc X 1.mov");
	expect(fileName("", "video/mp4")).toBe("file.mp4");
	expect(encodeURIComponent(fileName("😀".repeat(90), "image/gif"))).toMatch(/\.gif$/);
});

test("ranges", () => {
	expect(parseRange(null, 100)).toBeNull();
	expect(parseRange("bytes=0-1", 100)).toEqual({ start: 0, end: 1 });
	expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 });
	expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
	expect(parseRange("bytes=5-999", 100)).toEqual({ start: 5, end: 99 });
	expect(parseRange("bytes=100-", 100)).toBe(false);
	expect(parseRange("bytes=0-1,5-6", 100)).toBeNull();
});
