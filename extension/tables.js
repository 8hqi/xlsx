// Runs in the page, only when the popup is opened: returns its tables as text.
// The value of the last line is what chrome.scripting.executeScript gives back.
(() => {
	const MAX_TABLES = 30;
	const MAX_CELLS = 300000;

	const textOf = (el) => (el.innerText ?? el.textContent ?? "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();

	/** <table> -> rows of texts. A merged cell gives its text once, then empty cells. */
	const matrixOf = (table, room) => {
		const grid = [];
		let cells = 0;
		const rows = [...table.rows];
		for (let r = 0; r < rows.length; r++) {
			grid[r] ??= [];
			let c = 0;
			for (const cell of rows[r].cells) {
				while (grid[r][c] !== undefined) c++;
				// rowspan="0" means until the end of the table
				const height = Math.min(cell.rowSpan || rows.length, rows.length - r);
				const width = Math.min(cell.colSpan || 1, 1000);
				cells += width * height;
				if (cells > room) return { grid: grid.slice(0, r), cells, cut: true };
				for (let y = 0; y < height; y++) {
					grid[r + y] ??= [];
					for (let x = 0; x < width; x++) grid[r + y][c + x] = y === 0 && x === 0 ? textOf(cell) : "";
				}
				c += width;
			}
		}
		return { grid, cells, cut: false };
	};

	const clean = (grid) => {
		const width = grid.reduce((n, row) => Math.max(n, row.length), 0);
		const full = grid.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ""));
		// columns of buttons, pictures and check boxes hold no text
		const kept = Array.from({ length: width }, (_, i) => i).filter((i) => full.some((row) => row[i] !== ""));
		return full.map((row) => kept.map((i) => row[i])).filter((row) => row.some((v) => v !== ""));
	};

	const nameOf = (table) => {
		const labelled = table.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map(textOf).join(" ");
		const own = (table.caption && textOf(table.caption)) || labelled || table.getAttribute("aria-label");
		if (own) return own.trim();
		// the last title written before the table
		let title = null;
		for (const heading of document.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
			if (table.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_PRECEDING) title = heading;
			else break;
		}
		return (title && textOf(title)) || document.title;
	};

	const isShown = (el) => (el.checkVisibility ? el.checkVisibility() : true);

	const found = [];
	let room = MAX_CELLS;
	for (const table of document.querySelectorAll("table")) {
		if (found.length === MAX_TABLES || room <= 0) break;
		// a table holding other ones is a page layout: the ones inside are read
		if (table.querySelector("table") || !isShown(table)) continue;
		const { grid, cells, cut } = matrixOf(table, room);
		const rows = clean(grid);
		if (rows.length < 2 || rows[0].length < 2) continue;
		room -= cells;
		found.push({ name: nameOf(table).replace(/\s+/g, " ").slice(0, 80), rows, cut });
	}
	return found;
})();
