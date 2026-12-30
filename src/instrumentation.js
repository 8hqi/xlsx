// Called once when the server starts.
export async function register() {
	// AUTOMATION_TIMER=off: the updates are only run by POST /api/automations/run
	if (process.env.NEXT_RUNTIME === "nodejs") {
		if (process.env.AUTOMATION_TIMER === "off" || process.env.NEXT_PHASE === "phase-production-build") return;
		const { startTimer } = await import("./lib/automations/timer");
		startTimer();
	}
}
