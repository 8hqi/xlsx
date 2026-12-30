import { NextResponse } from "next/server";

const CODES = [
	"connection", "privateAddress", "dnsFailed", "unreachable", "noTls", "certificate", "login", "noDatabase", "timeout", "lost", "tooOld",
	"sql", "tableTaken", "tableGone", "tableBusy", "unknown", "invalidData", "nameTooLong", "tooManyRows", "tooLarge",
];

/** The answer to an error of lib/pgWrite.js. Anything unexpected is logged by its kind only: its text could hold the connection. */
export function pgFailure(e) {
	if (!CODES.includes(e.code)) {
		console.error("PostgreSQL destination failed:", e.name, typeof e.code === "string" ? e.code : "");
		return NextResponse.json({ code: "failed" }, { status: 500 });
	}
	return NextResponse.json({
		code: e.code,
		...(e.field && { field: e.field }),
		...(e.row && { row: e.row }),
		...(e.message !== e.code && { message: e.message }),
	}, { status: e.code === "tooLarge" ? 413 : 400 });
}
