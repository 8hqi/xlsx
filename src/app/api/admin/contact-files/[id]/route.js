import { NextResponse } from "next/server";
import { adminOnly } from "@/lib/blog";
import { prisma } from "@/lib/prisma";
import { parseRange } from "@/utils/contact";

// GET (?download) -> a picture or video sent with a contact message, for admins only.
// Answers ranges: Safari plays no video without them.
export async function GET(request, { params }) {
	const { refused } = await adminOnly();
	if (refused) return refused;
	const { id } = await params;
	const file = await prisma.contactFile.findUnique({ where: { id }, select: { name: true, mime: true, size: true } });
	if (!file) return NextResponse.json({ code: "notFound" }, { status: 404 });

	const range = parseRange(request.headers.get("range"), file.size);
	if (range === false) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.size}` } });
	const { start, end } = range ?? { start: 0, end: file.size - 1 };
	const [part] = await prisma.$queryRaw`SELECT substring("bytes" FROM ${start + 1}::int FOR ${end - start + 1}::int) AS "bytes" FROM "contact_files" WHERE "id" = ${id}`;
	if (!part) return NextResponse.json({ code: "notFound" }, { status: 404 });

	const kind = new URL(request.url).searchParams.has("download") ? "attachment" : "inline";
	return new Response(part.bytes, {
		status: range ? 206 : 200,
		headers: {
			"Content-Type": file.mime,
			"Content-Length": String(end - start + 1),
			"Accept-Ranges": "bytes",
			...(range && { "Content-Range": `bytes ${start}-${end}/${file.size}` }),
			"Content-Disposition": `${kind}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
			"Cache-Control": "private, no-store",
			"X-Content-Type-Options": "nosniff",
			"Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
		},
	});
}
