// The Markdown of the blog -> a tree, drawn by Components/Blog/Markdown.jsx as React elements.
// Nothing is ever read as HTML: "<script>" in an article is shown as text.
// Known: # titles, **bold**, *italic*, ~~struck~~, `code`, ``` blocks, [links](url), ![pictures](url),
// - and 1. lists, > quotes, | tables |, --- lines. A line break is kept.

/** Addresses a link or a picture may have; null for the others ("javascript:"...). */
export function safeUrl(url, { image = false } = {}) {
	const text = url.trim();
	if (/[\s\\\u0000-\u001f]/.test(text)) return null;
	if (/^\/(?!\/)/.test(text)) return text;
	if (/^https?:\/\//i.test(text)) return URL.canParse(text) ? text : null;
	return !image && (/^#/.test(text) || /^mailto:[^\s@]+@[^\s@]+$/i.test(text)) ? text : null;
}

const INLINE = new RegExp([
	"\\\\([\\\\`*_~\\[\\]()#+.!|>-])", // 1 escaped
	"(`+)([^`]|[^`][\\s\\S]*?[^`])\\2(?!`)", // 2, 3 code
	"!\\[([^\\]\\n]*)\\]\\(([^()\\s]+)\\)", // 4, 5 picture
	"\\[([^\\]\\n]+)\\]\\(([^()\\s]+)\\)", // 6, 7 link
	"\\*\\*(?=\\S)([^\\n]*?\\S)\\*\\*(?!\\*)", // 8 bold
	"~~(?=\\S)([^\\n]*?\\S)~~", // 9 struck
	"\\*(?=[^\\s*])([^*\\n]*?[^\\s*])\\*", // 10 italic
	"(?<![\\p{L}\\p{N}_])_(?=[^\\s_])([^_\\n]*?[^\\s_])_(?![\\p{L}\\p{N}_])", // 11 italic
	"(https?:\\/\\/[^\\s<>()]*[^\\s<>().,;:!?\"'»])", // 12 address
	"(\\n)", // 13
].join("|"), "gu");

export function parseInline(text, depth = 0) {
	const out = [];
	let last = 0;
	const inside = (value) => (depth < 5 ? parseInline(value, depth + 1) : [value]);
	for (const m of text.matchAll(INLINE)) {
		if (m.index > last) out.push(text.slice(last, m.index));
		last = m.index + m[0].length;
		if (m[1] !== undefined) out.push(m[1]);
		else if (m[3] !== undefined) out.push({ type: "code", text: m[3].trim() });
		else if (m[5] !== undefined) {
			const src = safeUrl(m[5], { image: true });
			out.push(src ? { type: "image", src, alt: m[4] } : m[0]);
		} else if (m[7] !== undefined) {
			const href = safeUrl(m[7]);
			out.push(href ? { type: "link", href, children: inside(m[6]) } : m[0]);
		} else if (m[8] !== undefined) out.push({ type: "strong", children: inside(m[8]) });
		else if (m[9] !== undefined) out.push({ type: "del", children: inside(m[9]) });
		else if (m[10] !== undefined || m[11] !== undefined) out.push({ type: "em", children: inside(m[10] ?? m[11]) });
		else if (m[12] !== undefined) out.push(safeUrl(m[12]) ? { type: "link", href: m[12], children: [m[12]] } : m[0]);
		else out.push({ type: "br" });
	}
	if (last < text.length) out.push(text.slice(last));
	return out;
}

const FENCE = /^ {0,3}```\s*([\w+-]*)\s*$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const RULE = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_LINE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const cellsOf = (line) => line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => parseInline(c.trim()));
const isTable = (lines, i) => lines[i].includes("|") && (lines[i + 1] ?? "").includes("-") && TABLE_LINE.test(lines[i + 1])
	&& cellsOf(lines[i]).length === cellsOf(lines[i + 1]).length;

/** Markdown -> blocks */
export function parseMarkdown(source, depth = 0) {
	const lines = Array.isArray(source) ? source : String(source).replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n");
	const blocks = [];
	const inside = (own) => (depth < 6 ? parseMarkdown(own, depth + 1) : [{ type: "paragraph", children: [own.join(" ")] }]);
	const starts = (i) => FENCE.test(lines[i]) || HEADING.test(lines[i]) || RULE.test(lines[i]) || QUOTE.test(lines[i]) || ITEM.test(lines[i]) || isTable(lines, i);

	for (let i = 0; i < lines.length;) {
		const line = lines[i];
		if (!line.trim()) {
			i++;
			continue;
		}
		const fence = FENCE.exec(line);
		if (fence) {
			const own = [];
			for (i++; i < lines.length && !/^ {0,3}```\s*$/.test(lines[i]); i++) own.push(lines[i]);
			i++;
			blocks.push({ type: "pre", lang: fence[1], text: own.join("\n") });
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading) {
			// the title of the page is the h1
			blocks.push({ type: "heading", level: Math.min(4, Math.max(2, heading[1].length)), children: parseInline(heading[2]) });
			i++;
			continue;
		}
		if (RULE.test(line)) {
			blocks.push({ type: "rule" });
			i++;
			continue;
		}
		if (QUOTE.test(line)) {
			const own = [];
			for (; i < lines.length && QUOTE.test(lines[i]); i++) own.push(lines[i].replace(QUOTE, ""));
			blocks.push({ type: "quote", children: inside(own) });
			continue;
		}
		const item = ITEM.exec(line);
		if (item) {
			const ordered = /\d/.test(item[2]);
			const items = [];
			let own = null;
			for (; i < lines.length; i++) {
				const next = ITEM.exec(lines[i]);
				if (next && next[1].length < 2 && !RULE.test(lines[i])) {
					if (/\d/.test(next[2]) !== ordered) break;
					own = [next[3]];
					items.push(own);
				} else if (/^ {2,}\S/.test(lines[i])) own.push(lines[i].replace(/^ {2,4}/, ""));
				else if (!lines[i].trim() && lines.slice(i + 1).find((l) => l.trim())?.match(ordered ? /^( {2,}| ?\d{1,9}[.)] )/ : /^( {2,}| ?[-*+] )/)) own.push("");
				else break;
			}
			blocks.push({ type: "list", ordered, start: ordered ? parseInt(item[2], 10) : undefined, items: items.map(inside) });
			continue;
		}
		if (isTable(lines, i)) {
			const head = cellsOf(line);
			const rows = [];
			for (i += 2; i < lines.length && lines[i].includes("|") && lines[i].trim(); i++) {
				const cells = cellsOf(lines[i]);
				rows.push(head.map((_, c) => cells[c] ?? []));
			}
			blocks.push({ type: "table", head, rows });
			continue;
		}
		const own = [line.trim()];
		for (i++; i < lines.length && lines[i].trim() && !starts(i); i++) own.push(lines[i].trim());
		const children = parseInline(own.join("\n"));
		blocks.push(children.length === 1 && children[0].type === "image" ? { ...children[0], type: "figure" } : { type: "paragraph", children });
	}
	return blocks;
}
