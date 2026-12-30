// Looks for updates to run every minute, in the process of the site. Several processes may do it: see claimDue.
import { isAvailable } from "./config";
import { runDue } from "./run";

const EVERY_MS = 60_000;

export function startTimer() {
	// one per process, also when the code is loaded again during development
	if (globalThis.automationTimer || !isAvailable()) return;
	let busy = false;
	globalThis.automationTimer = setInterval(async () => {
		if (busy) return;
		busy = true;
		try {
			await runDue();
		} catch (e) {
			console.error("Automatic updates:", e?.name, e?.code ?? "");
		} finally {
			busy = false;
		}
	}, EVERY_MS);
	globalThis.automationTimer.unref?.();
}
