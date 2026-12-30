import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { badRequest, clientIp, getCurrentUser } from "@/lib/auth";
import { notifyContact } from "@/lib/mail";
import { LIMITS, hit } from "@/lib/rateLimit";
import { EMAIL, text } from "@/lib/validate";
import { CONTACT_TOPICS as TOPICS, FILE_LIMITS, fileName, filesError, mediaMime } from "@/utils/contact";

// the texts and the wrapping of the form, on top of the files
const MAX_BODY = FILE_LIMITS.total + 256 * 1024;
// anyone can send files: past this, messages only, until an admin deletes some
const MAX_STORED = 2 * 1024 ** 3;

const refuseFiles = (code) => badRequest("invalidData", { errors: { files: code } });

// POST { name, email, topic, message, website } as JSON, or as a form with up to 5 "files" (pictures and videos)
// -> stores the message (signed in or not)
export async function POST(request) {
	const limit = hit(`contact:${clientIp(request)}`, LIMITS.contact);
	if (!limit.ok) return NextResponse.json({ code: "tooManyAttempts", retryAfter: limit.retryAfter }, { status: 429 });

	// the size is known before anything is read in memory
	const length = request.headers.get("content-length");
	if (!length) return NextResponse.json({ code: "lengthRequired" }, { status: 411 });
	if (Number(length) > MAX_BODY) return refuseFiles("totalSize");

	let body, sent = [];
	if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
		const form = await request.formData().catch(() => null);
		if (!form) return badRequest();
		body = Object.fromEntries(form);
		sent = form.getAll("files").filter((f) => typeof f !== "string");
	} else body = (await request.json().catch(() => null)) ?? {};
	// hidden field that people leave empty: spam bots fill it and get a fake success
	if (body.website) return NextResponse.json({ sent: true }, { status: 201 });

	const name = text(body.name, { max: 100 });
	const email = text(body.email, { max: 200 })?.toLowerCase();
	const message = text(body.message, { max: 5000, min: 10 });
	const topic = TOPICS.includes(body.topic) ? body.topic : null;
	const errors = {};
	if (!name) errors.name = "required";
	if (!email || !EMAIL.test(email)) errors.email = "invalidEmail";
	if (!topic) errors.topic = "required";
	if (!message) errors.message = "messageLength";

	const files = await Promise.all(sent.map(async (file) => {
		const bytes = new Uint8Array(await file.arrayBuffer());
		return { name: file.name, mime: mediaMime(bytes.subarray(0, 64)), size: bytes.length, bytes };
	}));
	const wrong = filesError(files);
	if (wrong) errors.files = wrong;
	if (Object.keys(errors).length) return badRequest("invalidData", { errors });

	if (files.length) {
		const { _sum } = await prisma.contactFile.aggregate({ _sum: { size: true } });
		if (Number(_sum.size ?? 0) + files.reduce((sum, f) => sum + f.size, 0) > MAX_STORED) return refuseFiles("storage");
	}
	const user = await getCurrentUser();
	const stored = files.map((f) => ({ ...f, name: fileName(f.name, f.mime) }));
	await prisma.contactMessage.create({
		data: {
			name, email, topic, message, userId: user?.id ?? null,
			files: { create: stored },
		},
		select: { id: true },
	});
	// the visitor does not wait for the mail server
	after(() => notifyContact({ name, email, topic, message, files: stored }));
	return NextResponse.json({ sent: true }, { status: 201 });
}
