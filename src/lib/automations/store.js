// The automatic updates in the database: who may run one, and what is kept of a run.
import { randomUUID } from "node:crypto";
import { prisma } from "../prisma";
import { LEASE_MS } from "./config";

/** E-mails are only sent to an address its owner confirmed; another address in the account has to be confirmed again. */
export const isConfirmed = (user) => Boolean(user.email) && user.confirmedEmail === user.email;

/**
 * Takes the update that has been due for the longest time, for this process alone: another one skips the row while it
 * is locked, and then finds it held. The hours are those of the database, the same for every process.
 * @returns {Promise<{ id, leaseId } | null>}
 */
export async function claimDue() {
	const leaseId = randomUUID();
	const rows = await prisma.$queryRaw`
		UPDATE "automations" SET
			"lease_id" = ${leaseId},
			"lease_until" = (now() AT TIME ZONE 'UTC') + ${LEASE_MS / 1000}::int * interval '1 second',
			"attempts" = "attempts" + 1
		WHERE "id" = (
			SELECT a."id" FROM "automations" a JOIN "users" u ON u."id" = a."user_id"
			WHERE a."status" = 'active' AND a."next_run_at" <= (now() AT TIME ZONE 'UTC')
				AND (a."lease_until" IS NULL OR a."lease_until" < (now() AT TIME ZONE 'UTC'))
				AND u."confirmed_email" = u."email"
			ORDER BY a."next_run_at" LIMIT 1
			FOR UPDATE OF a SKIP LOCKED
		)
		RETURNING "id"`;
	return rows.length ? { id: rows[0].id, leaseId } : null;
}

/** Takes one update of a user, to run it now. null when it is running already, or not theirs. */
export async function claimOne(id, userId, now = new Date()) {
	const leaseId = randomUUID();
	const { count } = await prisma.automation.updateMany({
		where: { id, userId, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
		data: { leaseId, leaseUntil: new Date(now.getTime() + LEASE_MS) },
	});
	return count ? { id, leaseId } : null;
}

/** Changes an update as long as this process still holds it. @returns {Promise<boolean>} */
export async function updateHeld({ id, leaseId }, data, where = {}) {
	const { count } = await prisma.automation.updateMany({ where: { id, leaseId, ...where }, data });
	return count > 0;
}

export const isRunning = (row, now = new Date()) => row.leaseUntil !== null && row.leaseUntil > now;

/** What the page gets: never the secret, only which kind there is. */
export const publicAutomation = (row) => ({
	id: row.id,
	name: row.name,
	host: new URL(row.recipe.url).host,
	url: row.recipe.url,
	source: row.recipe.source.name,
	format: row.format,
	hour: row.hour,
	days: row.days,
	timeZone: row.timeZone,
	access: row.accessType,
	status: row.status,
	running: isRunning(row),
	nextRunAt: row.status === "active" ? row.nextRunAt : null,
	lastRunAt: row.lastRunAt,
	lastRows: row.lastRows,
	lastError: row.lastError,
	lastDetail: row.lastDetail,
});
