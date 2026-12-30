import { cleanSchedule, isTimeZone, nextRun } from "./schedule";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const next = (from, hour, timeZone, days = ALL) => nextRun({ hour, days, timeZone }, new Date(from)).toISOString();

test("later today, then tomorrow", () => {
	expect(next("2027-01-04T05:00:00Z", 8, "Europe/Paris")).toBe("2027-01-04T07:00:00.000Z");
	expect(next("2027-01-04T07:00:00Z", 8, "Europe/Paris")).toBe("2027-01-05T07:00:00.000Z");
	expect(next("2027-01-04T07:00:00.001Z", 8, "Europe/Paris")).toBe("2027-01-05T07:00:00.000Z");
	expect(next("2027-12-31T23:30:00Z", 0, "UTC")).toBe("2028-01-01T00:00:00.000Z");
});

test("the day is the one of the user, not of the server", () => {
	// already Tuesday 5 January in Tokyo
	expect(next("2027-01-04T16:00:00Z", 9, "Asia/Tokyo", [2])).toBe("2027-01-05T00:00:00.000Z");
	// still Sunday in Los Angeles
	expect(next("2027-01-04T05:00:00Z", 22, "America/Los_Angeles", [0])).toBe("2027-01-04T06:00:00.000Z");
	expect(next("2027-01-04T10:00:00Z", 8, "UTC", [1])).toBe("2027-01-11T08:00:00.000Z");
	expect(next("2027-01-04T10:00:00Z", 8, "UTC", [1, 4])).toBe("2027-01-07T08:00:00.000Z");
});

test("the hour on the clock stays the same when the time changes", () => {
	// Paris: +1 until 28 March 2027, then +2
	expect(next("2027-03-27T08:00:00Z", 8, "Europe/Paris")).toBe("2027-03-28T06:00:00.000Z");
	expect(next("2027-10-30T07:00:00Z", 8, "Europe/Paris")).toBe("2027-10-31T07:00:00.000Z");
});

test("a skipped hour runs right after, once", () => {
	// 02:00 does not exist in Paris on 28 March
	expect(next("2027-03-27T12:00:00Z", 2, "Europe/Paris")).toBe("2027-03-28T01:00:00.000Z");
	expect(next("2027-03-28T01:00:00Z", 2, "Europe/Paris")).toBe("2027-03-29T00:00:00.000Z");
	expect(next("2027-03-13T12:00:00Z", 2, "America/New_York")).toBe("2027-03-14T07:00:00.000Z");
});

test("an hour that comes twice runs once", () => {
	// 02:00 comes at 00:00Z and at 01:00Z in Paris on 31 October
	expect(next("2027-10-30T12:00:00Z", 2, "Europe/Paris")).toBe("2027-10-31T00:00:00.000Z");
	expect(next("2027-10-31T00:00:00Z", 2, "Europe/Paris")).toBe("2027-11-01T01:00:00.000Z");
	expect(next("2027-10-31T00:30:00Z", 2, "Europe/Paris")).toBe("2027-11-01T01:00:00.000Z");
});

test("a year of runs has one per day, whatever the zone", () => {
	for (const timeZone of ["Africa/Casablanca", "Australia/Lord_Howe", "America/Santiago", "Asia/Kathmandu", "Africa/Cairo"]) {
		for (const hour of [0, 2, 3]) {
			let at = new Date("2027-01-01T12:00:00Z");
			const days = new Set();
			for (let i = 0; i < 365; i++) {
				at = nextRun({ hour, days: ALL, timeZone }, at);
				days.add(new Intl.DateTimeFormat("en-CA", { timeZone }).format(at));
			}
			expect(days.size).toBe(365);
		}
	}
});

test("only real schedules are kept", () => {
	expect(cleanSchedule({ hour: 8, days: [5, 1, 1], timeZone: "Africa/Casablanca", more: 1 })).toEqual({ hour: 8, days: [1, 5], timeZone: "Africa/Casablanca" });
	for (const wrong of [undefined, {}, { hour: 24, days: [1], timeZone: "UTC" }, { hour: 8, days: [], timeZone: "UTC" }, { hour: 8, days: [7], timeZone: "UTC" }, { hour: "8", days: [1], timeZone: "UTC" }, { hour: 8, days: [1], timeZone: "Mars/Base" }]) {
		expect(cleanSchedule(wrong)).toBeNull();
	}
	expect(isTimeZone("")).toBe(false);
});
