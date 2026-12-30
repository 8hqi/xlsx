import { imageMime, readPost, slugify } from "./blog";

const post = { title: " Créer un JSON, vite ! ", lang: "fr", content: "Bonjour", status: "published" };

test("addresses", () => {
	expect(slugify(" Créer un JSON, vite ! ")).toBe("creer-un-json-vite");
	expect(slugify("كيف أحوّل ملف Excel؟")).toBe("كيف-احول-ملف-excel");
	expect(slugify("../../admin")).toBe("admin");
	expect(slugify("a".repeat(99) + " b")).toBe("a".repeat(99));
	expect(slugify("!!!")).toBe("");
});

test("a post, as it is stored", () => {
	expect(readPost(post)).toEqual({ data: { title: "Créer un JSON, vite !", slug: "creer-un-json-vite", lang: "fr", status: "published", excerpt: "", content: "Bonjour", coverUrl: null } });
	expect(readPost({ ...post, slug: "Mon Adresse", role: "admin", id: 4 }).data).toMatchObject({ slug: "mon-adresse" });
	expect(Object.keys(readPost({ ...post, authorId: 9 }).data)).not.toContain("authorId");
});

test("what is refused", () => {
	const errors = (patch) => readPost({ ...post, ...patch }).errors;
	expect(errors({ title: " " })).toEqual({ title: "required" });
	expect(errors({ content: " " })).toEqual({ content: "required" });
	expect(errors({ content: " ", status: "draft" })).toBeUndefined();
	expect(errors({ title: "a".repeat(151), lang: "de" })).toEqual({ title: "tooLong", lang: "invalid" });
	expect(errors({ title: "???" })).toEqual({ slug: "invalid" });
	expect(errors({ content: { a: 1 } })).toMatchObject({ content: "invalid" });
	for (const coverUrl of ["javascript:alert(1)", "http://a.com/x.png", "//a.com/x.png", "/api/auth/logout", 'https://a.com/"x']) expect(errors({ coverUrl })).toEqual({ coverUrl: "invalid" });
	expect(errors({ coverUrl: "/blog-images/123e4567-e89b-12d3-a456-426614174000" })).toBeUndefined();
	expect(readPost(null).errors).toBeTruthy();
});

test("pictures are known by their bytes", () => {
	const of = (text) => new Uint8Array(Buffer.from(text, "latin1"));
	expect(imageMime(of("\x89PNG\r\n\x1a\n..."))).toBe("image/png");
	expect(imageMime(of("\xff\xd8\xff\xe0"))).toBe("image/jpeg");
	expect(imageMime(of("GIF89a"))).toBe("image/gif");
	expect(imageMime(of("RIFF1234WEBP"))).toBe("image/webp");
	expect([of("<svg onload=alert(1)>"), of("<html>"), of("")].map(imageMime)).toEqual([null, null, null]);
});
