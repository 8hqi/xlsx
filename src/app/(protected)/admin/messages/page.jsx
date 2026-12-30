import { requireAdmin } from "@/lib/blog";
import { prisma } from "@/lib/prisma";
import { idParam } from "@/lib/validate";
import AdminMessages from "@/Components/Messages/AdminMessages";

export const metadata = { title: "Messages | MCP Data Kit", robots: { index: false } };

const PAGE = 30;

export default async function Page({ searchParams }) {
	await requireAdmin("/admin/messages");
	const before = idParam((await searchParams).before);
	const found = await prisma.contactMessage.findMany({
		where: before ? { id: { lt: before } } : {},
		orderBy: { id: "desc" },
		take: PAGE + 1,
		select: {
			id: true, name: true, email: true, topic: true, message: true, createdAt: true,
			files: { select: { id: true, name: true, mime: true, size: true }, orderBy: { name: "asc" } },
		},
	});
	const messages = found.slice(0, PAGE).map((m) => ({ ...m, createdAt: m.createdAt.toISOString() }));
	return <AdminMessages key={before} messages={messages} older={found.length > PAGE ? messages.at(-1).id : null} newest={!before} />;
}
