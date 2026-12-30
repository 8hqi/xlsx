import { readFile, readdir } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";

// The scripts and styles of this version of the app, that the installed app keeps to work offline (public/sw.js).
// They are already public: every page links to some of them.
export const dynamic = "force-dynamic";

let files = null;

const list = async () => {
	const root = path.join(process.cwd(), ".next");
	const build = (await readFile(path.join(root, "BUILD_ID"), "utf8")).trim();
	const entries = await readdir(path.join(root, "static"), { recursive: true, withFileTypes: true });
	return {
		build,
		files: entries
			.filter((e) => e.isFile() && !e.name.endsWith(".map"))
			.map((e) => path.relative(root, path.join(e.parentPath ?? e.path, e.name)).split(path.sep).map(encodeURIComponent).join("/"))
			.map((file) => `/_next/${file}`)
			.sort(),
	};
};

export async function GET() {
	if (process.env.NODE_ENV !== "production") return NextResponse.json({ code: "notFound" }, { status: 404 });
	files ??= await list();
	return NextResponse.json(files, { headers: { "Cache-Control": "no-store" } });
}
