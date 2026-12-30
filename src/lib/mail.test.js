import { createTransport } from "nodemailer";
import { contactEmail, notifyContact, sendToUser } from "./mail";

jest.mock("nodemailer", () => ({ createTransport: jest.fn() }));

const message = { name: "Amal", email: "amal@example.com", topic: "bug", message: "Ligne 1\nLigne 2", files: [{ name: "capture.png", size: 2 * 1024 * 1024 }] };
const env = { SMTP_HOST: "smtp.test", CONTACT_EMAIL_TO: "me@example.com", SMTP_USER: "bot@example.com", SMTP_PASSWORD: "x" };
const sendMail = jest.fn();
beforeEach(() => {
	sendMail.mockReset().mockResolvedValue({});
	createTransport.mockReset().mockReturnValue({ sendMail });
});

test("the e-mail holds the message, its files and a link", () => {
	const mail = contactEmail(message, "https://x.test");
	expect(mail.subject).toBe("[MCP Data Kit] Bug : message de Amal");
	expect(mail.replyTo).toEqual({ name: "Amal", address: "amal@example.com" });
	for (const part of ["Ligne 1\nLigne 2", "- capture.png (2,0 Mo)", "https://x.test/admin/messages"]) expect(mail.text).toContain(part);
	expect(contactEmail({ ...message, name: "A\r\nBcc: b@x.test", files: [] }).subject).toBe("[MCP Data Kit] Bug : message de A Bcc: b@x.test");
});

test("nothing is sent until it is set up", async () => {
	expect(await notifyContact(message, {})).toBe(false);
	expect(await notifyContact(message, { ...env, CONTACT_EMAIL_TO: "" })).toBe(false);
	expect(createTransport).not.toHaveBeenCalled();
});

test("the password only goes through TLS", async () => {
	expect(await notifyContact(message, env)).toBe(true);
	expect(createTransport.mock.calls[0][0]).toMatchObject({ port: 587, secure: false, requireTLS: true });
	expect(sendMail.mock.calls[0][0]).toMatchObject({ from: "bot@example.com", to: "me@example.com" });
	await notifyContact(message, { ...env, SMTP_PORT: "465" });
	expect(createTransport.mock.calls[1][0]).toMatchObject({ port: 465, secure: true });
});

test("a mail server that is down throws nothing, and a flood is stopped", async () => {
	const log = jest.spyOn(console, "error").mockImplementation(() => {});
	sendMail.mockRejectedValueOnce(new Error("down"));
	expect(await notifyContact(message, env)).toBe(false);
	expect(log).toHaveBeenCalled();
	log.mockRestore();
	for (let i = 0; i < 40; i++) await notifyContact(message, env);
	expect(await notifyContact(message, env)).toBe(false);
	expect(sendMail.mock.calls.length).toBeLessThanOrEqual(30);
});

test("an e-mail to a user goes to one address, and a failure says nothing of the mail account", async () => {
	await sendToUser({ to: "a@example.com, b@example.com", subject: "Hi\r\nBcc: c@example.com", text: "x" }, env);
	expect(sendMail.mock.calls[0][0]).toMatchObject({
		from: "bot@example.com", to: { name: "", address: "a@example.com, b@example.com" }, subject: "Hi Bcc: c@example.com", disableFileAccess: true, disableUrlAccess: true,
	});
	const log = jest.spyOn(console, "error").mockImplementation(() => {});
	sendMail.mockRejectedValueOnce(new Error("535 bot@example.com refused"));
	await expect(sendToUser({ to: "a@example.com", subject: "x", text: "x" }, env)).rejects.toMatchObject({ code: "mailFailed", message: "mailFailed" });
	log.mockRestore();
});
