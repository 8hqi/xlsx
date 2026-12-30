// The tools, shared by the header menu, the home page and the landing sections of the tool pages.
// glyph: the "from → to" drawn with cells of a sheet (format names, not translated).
// formula: the same idea written as a spreadsheet formula (not translated), shown on the home page.
// related: the tools a landing section links to.

export const TOOLS = {
	"/excel-to-json": { formula: `=TOJSON(Sheet1!A1:F200)`, key: "nav.excelToJson", group: "sheets", glyph: ["XLSX", "→", "{ }"], related: ["/json-structure", "/visualizer", "/compare"] },
	"/json-structure": { formula: `=RESHAPE(data, "user.name")`, key: "nav.jsonStructure", group: "sheets", glyph: ["{ }", "⇢", "{ { } }"], related: ["/excel-to-json", "/visualizer", "/test-api"] },
	"/visualizer": { formula: `=DIAGRAM(data)`, key: "nav.visualizer", group: "sheets", glyph: ["{ }", "→", "◇–◇"], related: ["/excel-to-json", "/json-structure", "/test-api"] },
	"/fake-data": { formula: `=FAKE(1000, "name, email")`, key: "nav.fakeData", group: "sheets", glyph: ["A1", "×", "1000"], related: ["/excel-to-json", "/test-api", "/compare"] },
	"/combine": { formula: `=STACK(jan.xlsx, feb.xlsx)`, key: "nav.combine", group: "files", glyph: ["XLSX", "+", "XLSX"], related: ["/compare", "/excel-to-json", "/api-to-excel"] },
	"/compare": { formula: `=DIFF(old.xlsx, new.xlsx)`, key: "nav.compare", group: "files", glyph: ["A", "≠", "B"], related: ["/combine", "/excel-to-json", "/fake-data"] },
	"/test-api": { formula: `=FETCH("GET /users")`, key: "nav.testApi", group: "apis", glyph: ["GET", "→", "200"], related: ["/api-to-excel", "/excel-to-json", "/json-structure"] },
	"/api-to-excel": { formula: `=PAGES("/orders", 50)`, key: "nav.apiToExcel", group: "apis", glyph: ["API", "→", "XLSX"], related: ["/test-api", "/combine", "/mcp"] },
	"/mcp": { formula: `=MCP("search", B2)`, key: "nav.mcp", group: "apis", glyph: ["MCP", "→", "XLSX"], related: ["/excel-to-mcp", "/mcp-server", "/api-to-excel"] },
	"/excel-to-mcp": { formula: `=EACH(A2:A500, "create_issue")`, key: "nav.excelToMcp", group: "apis", glyph: ["XLSX", "→", "MCP"], related: ["/mcp", "/mcp-server", "/excel-to-json"] },
	"/mcp-server": { formula: `=ASK("Sum the sales by month")`, key: "nav.mcpServer", group: "apis", glyph: ["XLSX", "⇄", "AI"], related: ["/mcp", "/excel-to-mcp", "/compare"] },
};

export const TOOL_GROUPS = ["sheets", "files", "apis"];

// "nav.excelToJson" -> "excelToJson", the key of its description (nav.desc.*)
export const toolName = (key) => key.slice("nav.".length);
