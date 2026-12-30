// When an automatic update runs next: at an hour of the user's own clock, on some days of the week.

const DAY_MS = 24 * 60 * 60_000;

const partsIn = (timeZone) => new Intl.DateTimeFormat("en-US", {
	timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
});

/** What the clocks show at an instant, as if it were UTC. */
function wallClock(format, ms) {
	const p = Object.fromEntries(format.formatToParts(ms).map(({ type, value }) => [type, Number(value)]));
	return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

export function isTimeZone(value) {
	if (typeof value !== "string" || !value || value.length > 64) return false;
	try {
		partsIn(value);
		return true;
	} catch {
		return false;
	}
}

/** The instant at which the clocks show `wall`: the first one when an hour comes twice, the end of the gap when it is skipped. */
function instantOf(format, wall) {
	// the difference with UTC before and after any change around that time
	const [before, after] = [-DAY_MS, DAY_MS].map((shift) => {
		const at = wall + shift;
		return wallClock(format, at) - at;
	});
	const found = [wall - before, wall - after].filter((at) => wallClock(format, at) === wall);
	return found.length ? Math.min(...found) : wall - before;
}

/**
 * @param {{ hour: number, days: number[], timeZone: string }} schedule days: 0 is Sunday; all seven for every day
 * @param {Date} [from]
 * @returns {Date} the first run after `from`: at most one per day
 */
export function nextRun({ hour, days, timeZone }, from = new Date()) {
	const format = partsIn(timeZone);
	const now = Math.floor(from.getTime() / 1000) * 1000;
	const today = new Date(wallClock(format, now));
	for (let i = 0; i <= 8; i++) {
		const wall = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + i, hour);
		if (!days.includes(new Date(wall).getUTCDay())) continue;
		const at = instantOf(format, wall);
		if (at > from.getTime()) return new Date(at);
	}
	throw Object.assign(new Error("noDay"), { code: "noDay" });
}

/** What was sent -> { hour, days, timeZone }, or null. */
export function cleanSchedule({ hour, days, timeZone } = {}) {
	if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !isTimeZone(timeZone)) return null;
	if (!Array.isArray(days) || days.length === 0 || days.length > 7 || !days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return null;
	return { hour, days: [...new Set(days)].sort(), timeZone };
}
