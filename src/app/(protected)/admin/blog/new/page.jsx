import { requireAdmin } from "@/lib/blog";
import PostEditor from "@/Components/Blog/PostEditor";

export const metadata = { title: "Blog | XLSX", robots: { index: false } };

export default async function Page() {
	await requireAdmin("/admin/blog/new");
	return <PostEditor />;
}
