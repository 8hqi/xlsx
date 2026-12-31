// A table as a PDF file. The library and the fonts are only loaded when a PDF is made.
// The fonts are embedded: those every PDF reader has know neither Arabic nor Cyrillic.

const failure = (code) => Object.assign(new Error(code), { code });

/** More rows would hold the page for too long, and nobody reads them on paper. */
export const PDF_MAX_ROWS = 5000;
const PDF_MAX_CELL = 1000; // characters
const FONT = "DejaVuSans";
const MARGIN = 28;
const ARABIC = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;

/** Text comes in the order it is read and is drawn from left to right. The first letter gives the direction of the whole. */
const readingOrder = (text) => {
	const rtl = ARABIC.test(/\p{L}/u.exec(text)?.[0] ?? "");
	return { isInputVisual: false, isOutputVisual: true, isOutputRtl: false, isInputRtl: rtl, isSymmetricSwapping: rtl };
};

const cellText = (v) => {
	if (v === null || v === undefined) return "";
	return typeof v === "object" ? JSON.stringify(v) : String(v);
};

const toBase64 = (bytes) => {
	let text = "";
	for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(text);
};

let fonts;
/** The fonts, downloaded once. @returns {Promise<{ normal: string, bold: string }>} in base64 */
export function loadPdfFonts() {
	const load = async (url) => {
		const r = await fetch(url);
		if (!r.ok) throw failure("pdfLibrary");
		return toBase64(new Uint8Array(await r.arrayBuffer()));
	};
	fonts ??= Promise.all([
		load(new URL("dejavu-fonts-ttf/ttf/DejaVuSans.ttf", import.meta.url).toString()),
		load(new URL("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf", import.meta.url).toString()),
	]).then(([normal, bold]) => ({ normal, bold })).catch(() => {
		fonts = undefined; // tried again the next time
		throw failure("pdfLibrary");
	});
	return fonts;
}
const loadLibrary = () => Promise.all([import("jspdf"), import("jspdf-autotable")]).catch(() => { throw failure("pdfLibrary"); });

/**
 * @param {{ name?: string, columns: { name, type }[], rows: any[][] }} table
 * @param {{ normal: string, bold: string }} [given] the fonts in base64
 * @returns {Promise<{ bytes: Uint8Array, cut: number, unknown: number }>}
 *   cut: texts shortened; unknown: cells with characters the font doesn't have (Chinese, emoji…)
 * @throws {{ code: "pdfRows"|"pdfLibrary" }}
 */
export async function newPdfFile({ name = "data", columns, rows }, given) {
	if (rows.length > PDF_MAX_ROWS) throw failure("pdfRows");
	const [[{ jsPDF }, { autoTable }], { normal, bold }] = await Promise.all([loadLibrary(), given ?? loadPdfFonts()]);
	const doc = new jsPDF({ unit: "pt", format: "a4", orientation: columns.length > 5 ? "landscape" : "portrait", compress: true });
	for (const [style, data] of [["normal", normal], ["bold", bold]]) {
		doc.addFileToVFS(`${FONT}-${style}.ttf`, data);
		doc.addFont(`${FONT}-${style}.ttf`, FONT, style);
	}
	doc.setFont(FONT, "normal");

	const { metadata } = doc.getFont();
	const drawable = new Map();
	const isDrawable = (c) => {
		if (!drawable.has(c)) drawable.set(c, /\s/.test(c) || Boolean(metadata.characterToGlyph(c.codePointAt(0))));
		return drawable.get(c);
	};
	let cut = 0;
	let unknown = 0;
	const prepare = (v) => {
		let text = cellText(v);
		if (text.length > PDF_MAX_CELL) {
			cut++;
			text = `${text.slice(0, PDF_MAX_CELL)}…`;
		}
		if (![...text].every(isDrawable)) {
			unknown++;
			text = Array.from(text, (c) => (isDrawable(c) ? c : "?")).join("");
		}
		return text;
	};
	const cell = (v, styles) => {
		const content = prepare(v);
		return { content, styles: { ...styles, textOptions: readingOrder(content) } };
	};
	const align = columns.map(({ type }, i) => {
		if (["integer", "bigint", "float", "decimal"].includes(type)) return "right";
		return rows.slice(0, 50).some((row) => ARABIC.test(cellText(row[i]))) ? "right" : "left";
	});

	const title = prepare(name);
	doc.setProperties({ title });
	doc.setFont(FONT, "bold");
	doc.setFontSize(13);
	doc.text(title, MARGIN, 36, readingOrder(title));
	autoTable(doc, {
		startY: 50,
		margin: { top: MARGIN, bottom: 36, left: MARGIN, right: MARGIN },
		head: [columns.map((c, i) => cell(c.name, { halign: align[i] }))],
		body: rows.map((row) => columns.map((_, i) => cell(row[i]))),
		theme: "grid",
		// a table wider than the page goes on on the next ones
		horizontalPageBreak: true,
		styles: { font: FONT, fontSize: 8, cellPadding: 4, overflow: "linebreak", minCellWidth: 48, lineColor: 210, lineWidth: 0.5, textColor: 30 },
		headStyles: { font: FONT, fontStyle: "bold", fillColor: [36, 63, 214], textColor: 255 },
		alternateRowStyles: { fillColor: [246, 247, 251] },
		columnStyles: Object.fromEntries(align.map((halign, i) => [i, { halign }])),
	});

	const pages = doc.getNumberOfPages();
	doc.setFont(FONT, "normal");
	doc.setFontSize(8);
	doc.setTextColor(110);
	const { width, height } = doc.internal.pageSize;
	for (let page = 1; page <= pages; page++) {
		doc.setPage(page);
		doc.text(`${page} / ${pages}`, width / 2, height - 16, { align: "center" });
	}
	return { bytes: new Uint8Array(doc.output("arraybuffer")), cut, unknown };
}
