import { prisma } from "@/lib/prisma";

// GET -> a picture of the blog. It never changes under the same address.
export async function GET(_request, { params }) {
	const { id } = await params;
	const image = /^[\da-f-]{36}$/.test(id) ? await prisma.blogImage.findUnique({ where: { id } }) : null;
	if (!image) return new Response("Not found", { status: 404 });
	return new Response(image.bytes, {
		headers: {
			"Content-Type": image.mime,
			"Cache-Control": "public, max-age=31536000, immutable",
			"X-Content-Type-Options": "nosniff",
			"Content-Security-Policy": "default-src 'none'",
		},
	});
}
