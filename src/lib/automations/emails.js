// The e-mails of the automatic updates, in the language of the user. Plain text: nothing in the data is interpreted.
import { createI18n } from "@/i18n";
import { errorKey } from "@/utils/automationErrors";
import { stopToken } from "./tokens";

const texts = (language) => createI18n(language).getFixedT(language);
const lines = (...parts) => parts.filter(Boolean).join("\n\n");

const FILE_TYPES = {
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	csv: "text/csv; charset=utf-8",
};

/** "Orders / 2027" on 4 January -> "Orders 2027 2027-01-04.xlsx" */
export function fileName({ name, format, timeZone }, now = new Date()) {
	const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
	const base = name.replace(/[\p{C}\\/:*?"<>|]+/gu, " ").replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 80) || "data";
	return `${base} ${day}.${format}`;
}

/** What ends every e-mail of an update: how to stop them, also for the button of the mail programs. */
function withStop(automation, site, { subject, text, ...mail }) {
	const t = texts(automation.language);
	const link = `${site}/api/automations/stop?token=${stopToken(automation)}`;
	return {
		...mail,
		subject,
		text: `${lines(text, "--", t("automations.mail.footer", { link: `${site}/automations` }), t("automations.mail.stop", { link }))}\n`,
		headers: {
			"List-Unsubscribe": `<${link}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
			"Auto-Submitted": "auto-generated",
		},
	};
}

const words = (automation, t) => ({ name: automation.name, host: new URL(automation.recipe.url).host, source: automation.recipe.source.name, t });

/** The file, or a word saying that there was nothing to put in it. */
export function fileEmail(automation, { bytes, count, cut, unread, partial }, site, now = new Date()) {
	const { t, ...about } = words(automation, texts(automation.language));
	const filename = fileName(automation, now);
	return withStop(automation, site, {
		subject: t("automations.mail.fileSubject", about),
		text: count
			? lines(
				t("automations.mail.file", { ...about, count }),
				partial && t("automations.mail.partial"),
				unread > 0 && t("automations.mail.unread", { count: unread }),
				cut > 0 && t("automations.mail.cut", { count: cut }),
			)
			: t("automations.mail.noRows", about),
		...(count && { attachments: [{ filename, content: Buffer.from(bytes), contentType: FILE_TYPES[automation.format] }] }),
	});
}

/** Sent for the first failure only, then when the updates are stopped. */
export function failureEmail(automation, { code, detail }, { stopped = false, failures = 1 }, site) {
	const { t, ...about } = words(automation, texts(automation.language));
	return withStop(automation, site, {
		subject: t(stopped ? "automations.mail.stoppedSubject" : "automations.mail.failedSubject", about),
		text: lines(
			stopped ? t("automations.mail.stopped", { ...about, count: failures }) : t("automations.mail.failed", about),
			t(errorKey(code), about),
			detail && `${t("automations.mail.detail", about)}\n${detail}`,
			!stopped && t("automations.mail.again"),
		),
	});
}

/** Nothing the account holder wrote is in this one: the address may be someone else's. */
export function confirmEmail({ language, link }) {
	const t = texts(language);
	return {
		subject: t("automations.mail.confirmSubject"),
		text: `${lines(t("automations.mail.confirm"), link, t("automations.mail.confirmOther"))}\n`,
		headers: { "Auto-Submitted": "auto-generated" },
	};
}
