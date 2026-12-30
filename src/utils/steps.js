// Long work written as a generator that yields often: done at once in a test or a writing, or by small pieces that let
// the page answer in between.

/** Does all of it now. @returns what the generator returns */
export function runAll(steps) {
	for (;;) {
		const { done, value } = steps.next();
		if (done) return value;
	}
}

const PIECE = 8; // ms: under one frame

/** Does it by pieces of a few milliseconds. Aborting stops it and frees what it holds. */
export async function runSteps(steps, signal) {
	let end = performance.now() + PIECE;
	try {
		for (;;) {
			if (signal?.aborted) throw Object.assign(new Error("aborted"), { code: "aborted" });
			const { done, value } = steps.next();
			if (done) return value;
			if (performance.now() < end) continue;
			await new Promise((resolve) => setTimeout(resolve));
			end = performance.now() + PIECE;
		}
	} finally {
		steps.return();
	}
}
