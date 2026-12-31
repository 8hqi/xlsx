import { requireAdmin } from "@/lib/blog";
import { usageBetween } from "@/lib/ai/usage";
import AdminUsage from "@/Components/Usage/AdminUsage";

export const metadata = { title: "AI cost | MCP Data Kit", robots: { index: false } };

const monthOf = (date) => date.toISOString().slice(0, 7);

// ?month=2027-01, this month otherwise
export default async function Page({ searchParams }) {
	await requireAdmin("/admin/usage");
	const { month: asked } = await searchParams;
	const now = monthOf(new Date());
	const month = /^20\d\d-(0[1-9]|1[0-2])$/.test(asked) && asked <= now ? asked : now;
	const [year, index] = month.split("-").map(Number);
	const from = new Date(Date.UTC(year, index - 1, 1));
	const to = new Date(Date.UTC(year, index, 1));
	return <AdminUsage month={month} previous={monthOf(new Date(Date.UTC(year, index - 2, 1)))} next={month < now ? monthOf(to) : null} usage={await usageBetween(from, to)} />;
}
