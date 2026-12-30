// What one call may cost. The tools run in the process of the site, one after the other: these sizes keep the worst
// call around a second (measured, see limits.test.js), and the page /mcp-server shows them.
export const MAX_BODY = 4 * 1024 * 1024; // bytes of a request
export const MAX_FILE = 3 * 1024 * 1024 - 4096; // bytes of a file: base64 makes it a third longer, and the message needs room
export const MAX_UNZIPPED = 10 * 1024 * 1024; // bytes of the parts of a workbook that are read
export const MAX_TAGS = 500_000; // XML tags in them: a cell takes four, and four more for a text
export const MAX_SHEET_CELLS = 100_000; // rows x columns of a sheet that is read
export const MAX_ROWS = 5_000; // rows given to a tool
export const MAX_COLUMNS = 200;
export const MAX_CELLS = 50_000; // values given to a tool, empty ones included
export const MAX_DEPTH = 8; // objects inside objects
export const MAX_FAKE_ROWS = 1_000;
export const MAX_FAKE_VALUES = 20_000;
export const MAX_OUTPUT = 1_000_000; // characters of the JSON of a reply
export const MAX_BATCH = 10; // messages sent together, which only the version 2025-03-26 allows
