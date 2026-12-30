import { ENV, recipe } from "./__fixtures__/fakes";
import { confirmEmail, failureEmail, fileEmail, fileName } from "./emails";
import { openStop } from "./tokens";

const before = { ...process.env };
beforeAll(() => { Object.assign(process.env, ENV); });
afterAll(() => { process.env = before; });

const site = "https://x.test";
const automation = { id: "a1", name: "Orders", format: "csv", language: "en", timeZone: "Asia/Tokyo", recipe };
const done = { bytes: new Uint8Array([97]), count: 1, cut: 0, unread: 0, partial: false };

test("every e-mail of an update can stop it, also from the mail program", () => {
	for (const mail of [fileEmail(automation, done, site), failureEmail(automation, { code: "auth" }, {}, site), failureEmail(automation, { code: "auth" }, { stopped: true, failures: 5 }, site)]) {
		const link = /^<(https:\/\/x\.test\/api\/automations\/stop\?token=(\S+))>$/.exec(mail.headers["List-Unsubscribe"]);
		expect(mail.text).toContain(link[1]);
		expect(openStop(link[2])).toMatchObject({ id: "a1" });
		expect(mail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
	}
});

test("the texts exist in the three languages, without a hole", () => {
	const texts = ["en", "fr", "ar"].map((language) => [
		fileEmail({ ...automation, language }, { ...done, count: 3, cut: 2, unread: 12, partial: true }, site),
		fileEmail({ ...automation, language }, { ...done, count: 0 }, site),
		failureEmail({ ...automation, language }, { code: "toolError", detail: "Unknown city" }, {}, site),
		failureEmail({ ...automation, language }, { code: "whatever" }, { stopped: true, failures: 5 }, site),
		confirmEmail({ language, link: "https://x.test/c" }),
	].map(({ subject, text }) => `${subject}\n${text}`));
	for (const all of texts) for (const text of all) expect(text).not.toMatch(/\{\{|automations\.|undefined|null/);
	expect(new Set(texts.flat()).size).toBe(15);
	expect(texts[0][0]).toContain("3 rows");
	expect(texts[0][0]).toContain("12 values");
	expect(texts[0][2]).toContain("Unknown city");
	expect(texts[1][3]).toContain("5 fois");
});

test("the name of the file has the day of the user, and nothing a system refuses", () => {
	const at = new Date("2027-01-04T20:00:00Z");
	expect(fileName(automation, at)).toBe("Orders 2027-01-05.csv");
	expect(fileName({ ...automation, name: '../a\r\nb: "c"?.' }, at)).toBe("a b c 2027-01-05.csv");
	expect(fileName({ ...automation, name: "???" }, at)).toBe("data 2027-01-05.csv");
});
