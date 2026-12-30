// Runs the automatic updates: reading the data, making the file, sending it, and keeping what happened.
import { automationError } from "@/utils/automationErrors";
import { cleanRecipe } from "@/utils/mcp/recipe";
import { sendToUser } from "../mail";
import { prisma } from "../prisma";
import { isOldBox } from "../secretBox";
import { accessData, hideSecrets, readAccess } from "./access";
import { LEASE_MS, MAX_ATTEMPTS, MAX_FAILURES, RUN_MS, isAvailable, siteUrl } from "./config";
import { failureEmail, fileEmail } from "./emails";
import { extract } from "./extract";
import { nextRun } from "./schedule";
import { claimDue, isConfirmed, updateHeld } from "./store";

const WORKERS = 2; // the site stays quick while updates run
const MAX_DETAIL = 500;

const failure = (code) => Object.assign(new Error(code), { code });

/** { code, detail } of what was thrown: the server's own words, without the keys it may repeat. */
export function describeError(e, ...accesses) {
	const code = automationError(e?.code);
	// the other messages come from the code of this site
	const said = ["rpc", "toolError", "noTool", "notReadOnly", "argsGone"].includes(code) && e.message !== e.code ? String(e.message ?? "") : "";
	const text = said || (["status", "forbidden"].includes(code) && e.status ? `HTTP ${e.status}` : "");
	return { code, detail: accesses.reduce(hideSecrets, text).replace(/[\p{C}\s]+/gu, " ").trim().slice(0, MAX_DETAIL) || null };
}

/** The file of an update. A renewed sign in is saved at once, unless the user gave another access meanwhile. */
async function makeUpdate(row, accesses) {
	const [access] = accesses;
	let { secret } = row;
	const keep = async (next) => {
		if (next !== access) accesses.push(next);
		const data = accessData(next, row);
		const { count } = await prisma.automation.updateMany({ where: { id: row.id, secret }, data });
		if (count) secret = data.secret;
	};
	// the key of the site was changed
	if (secret && isOldBox(secret)) await keep(access);
	const recipe = cleanRecipe(row.recipe);
	if (!recipe) throw failure("structure");
	return extract({ recipe, access, format: row.format, name: row.name, signal: AbortSignal.timeout(RUN_MS), onTokens: keep });
}

const load = ({ id, leaseId }) => prisma.automation.findFirst({ where: { id, leaseId }, include: { user: true } });

/**
 * Runs an update held by this process.
 * @param {{ id, leaseId }} held of store.js
 * @param {{ byHand?: boolean }} [options] byHand: the user asked for it and is looking: failures are not counted
 * @returns {Promise<"sent"|"failed"|"dropped">} dropped: deleted, paused, or held by another process meanwhile
 */
export async function runAutomation(held, { byHand = false } = {}) {
	const row = await load(held);
	if (!row) return "dropped";
	const site = siteUrl();
	const stillWanted = byHand ? {} : { status: "active" };
	const accesses = []; // the one that was stored, then the renewed ones
	let error;
	let done;
	try {
		if (row.attempts > MAX_ATTEMPTS) throw failure("crashed");
		accesses.push(readAccess(row));
		done = await makeUpdate(row, accesses);
	} catch (e) {
		error = describeError(e, ...accesses);
		if (error.code === "failed") console.error(`Automatic update ${row.id} failed:`, e?.name, e?.code ?? "");
	}

	// Read again: the schedule or the address may have changed. The next run is set before the e-mail leaves: if this
	// process stops now, one e-mail may be missing, but none is sent twice.
	const now = new Date();
	const fresh = await load(held);
	if (!fresh || !isConfirmed(fresh.user)
		|| !await updateHeld(held, { nextRunAt: nextRun(fresh, now), attempts: 0 }, { ...stillWanted, leaseUntil: { gt: now } })) {
		await updateHeld(held, { leaseId: null, leaseUntil: null, attempts: 0 });
		return "dropped";
	}

	const send = (mail) => sendToUser({ to: fresh.user.email, ...mail });
	if (!error) {
		try {
			// the format may have been changed while the file was made
			await send(fileEmail({ ...fresh, format: row.format }, done, site, now));
		} catch (e) {
			error = describeError(e, ...accesses);
		}
	}
	const ended = { leaseId: null, leaseUntil: null, lastRunAt: now };
	if (!error) {
		await updateHeld(held, { ...ended, failures: 0, lastRows: done.count, lastError: null, lastDetail: null });
		return "sent";
	}

	// a mail server that is down is not the fault of the user's update
	const counted = !byHand && error.code !== "mailFailed";
	const failures = fresh.failures + (counted ? 1 : 0);
	const stopped = counted && failures >= MAX_FAILURES;
	const kept = await updateHeld(held, {
		...ended, failures, lastRows: null, lastError: error.code, lastDetail: error.detail, ...(stopped && { status: "failed" }),
	});
	if (kept && counted && (failures === 1 || stopped)) {
		await send(failureEmail(fresh, error, { stopped, failures }, site)).catch(() => {});
	}
	return "failed";
}

/**
 * Runs everything that is due.
 * @param {{ timeMs?: number }} [options] no new one is started after this time; the others wait for the next call
 * @returns {Promise<number>} how many were run
 */
export async function runDue({ timeMs = LEASE_MS } = {}) {
	if (!isAvailable()) return 0;
	const end = Date.now() + timeMs;
	let count = 0;
	const work = async () => {
		while (Date.now() < end) {
			const held = await claimDue();
			if (!held) return;
			count++;
			// one that breaks must not keep the others from running; its time will run out
			await runAutomation(held).catch((e) => console.error(`Automatic update ${held.id} broke:`, e?.name, e?.code ?? ""));
		}
	};
	await Promise.all(Array.from({ length: WORKERS }, work));
	return count;
}
