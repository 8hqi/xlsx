// E-mails sent by the server, through the SMTP account of the environment (see .env.example).
import { createTransport } from "nodemailer";
import fr from "@/i18n/locales/fr.json";
import { megabytes } from "@/utils/contact";
import { LIMITS, hit } from "./rateLimit";

/** What tells the administrators about a new contact message: { subject, text, replyTo }. Plain text: nothing a visitor writes is interpreted. */
export function contactEmail({ name, email, topic, message, files }, appUrl) {
	const label = fr.contact.topics[topic];
	return {
		// an object, so that the name cannot add other addresses
		replyTo: { name, address: email },
		subject: `[MCP Data Kit] ${label} : message de ${name}`.replace(/[\s\p{C}]+/gu, " "),
		text: [
			`De : ${name} (${email})\nSujet : ${label}`,
			message,
			files.length && `Fichiers joints :\n${files.map((f) => `- ${f.name} (${megabytes(f.size, "fr")} Mo)`).join("\n")}`,
			// not guessed from the request: its Host header can be made up
			appUrl ? `Voir le message : ${new URL("/admin/messages", appUrl)}` : "Le message est dans la page « Messages de contact » du site (/admin/messages).",
			"Répondre à cet e-mail écrit directement au visiteur.",
		].filter(Boolean).join("\n\n"),
	};
}

/** The SMTP account of the environment, and the sender. */
function openMail({ SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM }) {
	const port = Number(SMTP_PORT) || 587;
	const transport = createTransport({
		host: SMTP_HOST,
		port,
		secure: port === 465, // the other ports switch to TLS with STARTTLS
		requireTLS: Boolean(SMTP_USER) && port !== 465, // the password never leaves in clear
		auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
		connectionTimeout: 10_000,
		greetingTimeout: 10_000,
		socketTimeout: 20_000,
	});
	return { transport, from: SMTP_FROM || SMTP_USER };
}

/**
 * Sends an e-mail to one user, at an address that was confirmed.
 * @param {{ to: string, subject: string, text: string, headers?: object, attachments?: object[] }} mail
 * @throws {{ code: "mailFailed" }}
 */
export async function sendToUser({ to, subject, ...mail }, env = process.env) {
	try {
		const { transport, from } = openMail(env);
		await transport.sendMail({
			...mail,
			from,
			// an object, so that a strange address cannot become several
			to: { name: "", address: to },
			subject: subject.replace(/[\s\p{C}]+/gu, " "),
			// nothing in it may be read from a file or another site
			disableFileAccess: true,
			disableUrlAccess: true,
		});
	} catch (e) {
		// the reason is for the administrator: it can name the mail account
		console.error("E-mail not sent:", e.message);
		throw Object.assign(new Error("mailFailed"), { code: "mailFailed" });
	}
}

/**
 * Tells CONTACT_EMAIL_TO about a message that is already stored. Never throws: a mail server that is down must not lose the message.
 * Does nothing without SMTP_HOST and CONTACT_EMAIL_TO.
 */
export async function notifyContact(message, env = process.env) {
	const { SMTP_HOST, CONTACT_EMAIL_TO, APP_URL } = env;
	if (!SMTP_HOST || !CONTACT_EMAIL_TO) return false;
	// a flood of messages must not fill the mailbox, nor block the SMTP account
	if (!hit("contactEmail", LIMITS.contactEmail).ok) return false;
	try {
		const { transport, from } = openMail(env);
		await transport.sendMail({ from, to: CONTACT_EMAIL_TO, ...contactEmail(message, APP_URL) });
		return true;
	} catch (e) {
		console.error("Contact e-mail not sent:", e.message);
		return false;
	}
}
