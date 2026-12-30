// Opens a workbook sent by anyone. Its parts are unpacked here, within a total size, and the Excel library only gets the
// cells of one sheet and what they need, in a new archive. The rest can be made very slow to read: one link that covers
// a whole sheet is enough to keep the library busy for minutes.
import { inflateRawSync } from "node:zlib";
import { zipSync } from "fflate";
import { MAX_TAGS, MAX_UNZIPPED } from "./limits";
import { refuse } from "./refuse";

const unreadable = () => refuse("The file could not be read: it is not a complete .xlsx file. Check that its whole content was sent, in base64.");
const tooLarge = () => refuse(`The sheet is too large once opened (${MAX_UNZIPPED / 1024 / 1024} MB at most, with the texts of the workbook). Keep fewer rows, or send the sheet as CSV.`);

const MAX_PARTS = 2_000;
const MAX_FORMAT = 600; // characters of a number format; Excel stops at 255, before special characters are escaped
// some versions of Excel number these parts: workbook2.xml
const WORKBOOK = /^xl\/workbook\d*\.xml$/i;
const RELATIONS = /^xl\/_rels\/workbook\d*\.xml\.rels$/i;
const SHARED = /^xl\/(sharedStrings|styles|theme\/theme)\d*\.xml$/i;

/** The files listed at the end of the archive. */
function directory(view) {
	let end = view.byteLength - 22;
	const last = Math.max(0, end - 0xffff); // a comment may follow
	while (end >= last && view.getUint32(end, true) !== 0x06054b50) end--;
	if (end < last) throw unreadable();
	const count = view.getUint16(end + 10, true);
	if (count > MAX_PARTS) throw refuse("The workbook holds too many parts. Copy the sheet into a new workbook.");
	const files = [];
	let at = view.getUint32(end + 16, true);
	for (let i = 0; i < count; i++) {
		if (view.getUint32(at, true) !== 0x02014b50) throw unreadable();
		const [nameLength, extraLength, commentLength] = [28, 30, 32].map((o) => view.getUint16(at + o, true));
		files.push({
			encrypted: (view.getUint16(at + 8, true) & 1) === 1,
			method: view.getUint16(at + 10, true),
			packed: view.getUint32(at + 20, true),
			size: view.getUint32(at + 24, true),
			offset: view.getUint32(at + 42, true),
			name: new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + at + 46, nameLength)),
		});
		at += 46 + nameLength + extraLength + commentLength;
	}
	return files;
}

/** Slow to read, and never written by Office: comments and declarations inside the XML, huge number formats, tiny tags. */
function checkXml(part, room) {
	const count = (mark, most, error) => {
		let n = 0;
		for (let at = part.indexOf(mark); at !== -1; at = part.indexOf(mark, at + mark.length)) if (++n > most) throw error();
		return n;
	};
	count("<!", 50, unreadable);
	room.tags -= count("<", room.tags, tooLarge);
	for (let at = part.indexOf("formatCode="); at !== -1; at = part.indexOf("formatCode=", at + 1)) {
		const end = part.indexOf(part[at + 11], at + 12);
		if (end === -1 || end - at > MAX_FORMAT) throw refuse("The workbook has a number format that is too long. Copy the values into a new workbook.");
	}
}

/** The rows of a sheet and nothing around them: no size, links, merged cells... */
function onlyRows(part) {
	const xml = part.toString("latin1"); // one character per byte
	const start = /<(?:\w{1,20}:)?sheetData(?:\s[^<>]{0,500})?>/.exec(xml);
	const from = start ? start.index + start[0].length : 0;
	const to = xml.lastIndexOf("</", xml.lastIndexOf("sheetData>"));
	return Buffer.from(`<worksheet><sheetData>${start && to > from ? xml.slice(from, to) : ""}</sheetData></worksheet>`, "latin1");
}

const OFFICE = "application/vnd.openxmlformats-officedocument";
const TYPES = [
	[WORKBOOK, "spreadsheetml.sheet.main+xml"],
	[/^xl\/sharedStrings/i, "spreadsheetml.sharedStrings+xml"],
	[/^xl\/styles/i, "spreadsheetml.styles+xml"],
	[/^xl\/theme/i, "theme+xml"],
	[RELATIONS, null],
	[/^/, "spreadsheetml.worksheet+xml"],
];

/** The list of the parts is written again: the one of the file names parts that are left out. */
function contentTypes(names) {
	const lines = names.map((name) => [name, TYPES.find(([pattern]) => pattern.test(name))[1]]).filter(([, type]) => type)
		.map(([name, type]) => `<Override PartName="/${name}" ContentType="${OFFICE}.${type}"/>`);
	return Buffer.from(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${lines.join("")}</Types>`);
}

const attribute = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*["']([^"'<>]*)["']`).exec(tag)?.[1];

/** Path of a sheet, from the list of the workbook. */
function sheetPath(parts, index) {
	const text = (pattern) => Object.entries(parts).find(([name]) => pattern.test(name))?.[1].toString("utf8") ?? "";
	const tags = (xml, name) => xml.match(new RegExp(`<(?:\\w{1,20}:)?${name}\\s[^<>]*>`, "g")) ?? [];
	const id = attribute(tags(text(WORKBOOK), "sheet")[index] ?? "", "\\w{1,20}:id");
	const target = id && tags(text(RELATIONS), "Relationship").find((tag) => attribute(tag, "Id") === id);
	const path = target ? attribute(target, "Target") : null;
	if (!path) return null;
	return path.startsWith("/") ? path.slice(1) : `xl/${path.replace(/^\.\//, "")}`;
}

/**
 * @param {Uint8Array} bytes an .xlsx or .xlsm file
 * @returns {{ list: Uint8Array, sheet: (index: number) => Uint8Array }} workbooks for the library: one with only the list
 *   of the sheets, one with the cells of a sheet
 */
export function openWorkbook(bytes) {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const room = { bytes: MAX_UNZIPPED, tags: MAX_TAGS };

	const unpack = (file) => {
		if (file.encrypted) throw refuse("The workbook is protected by a password. Remove the password first.");
		if (file.size > room.bytes) throw tooLarge();
		if (view.getUint32(file.offset, true) !== 0x04034b50) throw unreadable();
		const start = file.offset + 30 + view.getUint16(file.offset + 26, true) + view.getUint16(file.offset + 28, true);
		let part = Buffer.from(bytes.buffer, bytes.byteOffset + start, file.packed);
		if (file.method === 8) {
			try {
				// stops as soon as there is more than announced
				part = inflateRawSync(part, { maxOutputLength: Math.max(1, file.size) });
			} catch (e) {
				throw e.code === "ERR_BUFFER_TOO_LARGE" ? tooLarge() : unreadable();
			}
		} else if (file.method !== 0) throw unreadable();
		room.bytes -= part.length;
		if (room.bytes < 0) throw tooLarge();
		return part;
	};
	const guarded = (fn) => {
		try {
			return fn();
		} catch (e) {
			throw e.name === "RangeError" ? unreadable() : e; // read past the end of a cut file
		}
	};
	const read = (files, change = (part) => part) => Object.fromEntries(files.map((file) => {
		const part = change(unpack(file));
		checkXml(part, room);
		return [file.name, part];
	}));
	const zip = (parts) => zipSync({ "[Content_Types].xml": contentTypes(Object.keys(parts)), ...parts }, { level: 0 });

	return guarded(() => {
		const files = directory(view);
		if (!files.some(({ name }) => WORKBOOK.test(name))) {
			throw refuse("This archive is not an Excel workbook in the .xlsx format. Save the file as .xlsx or CSV.");
		}
		const book = read(files.filter(({ name }) => WORKBOOK.test(name) || RELATIONS.test(name)));
		return {
			list: zip(book),
			sheet: (index) => guarded(() => {
				const path = sheetPath(book, index)?.toLowerCase();
				const file = files.find(({ name }) => name.toLowerCase() === path);
				if (!file) throw unreadable();
				return zip({ ...book, ...read(files.filter(({ name }) => SHARED.test(name))), ...read([file], onlyRows) });
			}),
		};
	});
}
