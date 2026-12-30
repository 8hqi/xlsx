// What can go wrong with an automatic update, for the page and for the e-mails.
export const AUTOMATION_ERRORS = [
	"auth", "signInAgain", "forbidden", "status", "notMcp", "rpc", "toolError", "inputRequired", "noTool", "notReadOnly", "argsGone",
	"noData", "noList", "structure", "truncated", "tooMuchData", "fileTooBig", "timeLimit", "unreachable", "privateAddress", "sealed",
	"mailFailed", "crashed", "failed",
];

const SAME = {
	aborted: "timeLimit", timeout: "unreachable", network: "unreachable", dnsFailed: "unreachable", lost: "unreachable",
	version: "notMcp", sessionHidden: "notMcp", invalidUrl: "unreachable", badCursor: "noList", redirect: "status",
};

/** Any code thrown while an update runs -> one of the list. */
export const automationError = (code) => (AUTOMATION_ERRORS.includes(code) ? code : SAME[code] ?? "failed");
export const errorKey = (code) => `automations.errors.${automationError(code)}`;
