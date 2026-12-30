import { randomBytes } from "node:crypto";
import { hasSecretKey, isOldBox, seal, unseal } from "./secretBox";

const env = { AUTOMATION_KEY: randomBytes(32).toString("hex") };
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

test("gives back what was sealed, in a different box each time", () => {
	const box = seal("clé secrète", "a:1", env);
	expect(box).not.toContain("secr");
	expect(unseal(box, "a:1", env)).toBe("clé secrète");
	expect(seal("clé secrète", "a:1", env)).not.toBe(box);
	const base64 = { AUTOMATION_KEY: randomBytes(32).toString("base64") };
	expect(unseal(seal("x", "a", base64), "a", base64)).toBe("x");
});

test("a changed box, another record or another key opens nothing", () => {
	const box = seal("secret", "a:1", env);
	expect(code(() => unseal(box, "a:2", env))).toBe("sealed");
	expect(code(() => unseal(box, "a:1", { AUTOMATION_KEY: randomBytes(32).toString("hex") }))).toBe("sealed");
	const parts = box.split(".");
	for (let i = 0; i < parts.length; i++) {
		const changed = parts.map((p, n) => (n === i ? `${p[0] === "A" ? "B" : "A"}${p.slice(1)}` : p)).join(".");
		expect(code(() => unseal(changed, "a:1", env))).toBe("sealed");
	}
	// a short tag would be easy to guess
	expect(code(() => unseal([parts[0], parts[1], parts[2].slice(0, 6), parts[3]].join("."), "a:1", env))).toBe("sealed");
	for (const wrong of ["", "1", "1..", "1....", null, undefined]) expect(code(() => unseal(wrong, "a:1", env))).toBe("sealed");
});

test("the key can be replaced: old boxes open while the old key is listed", () => {
	const box = seal("secret", "a", env);
	const next = { AUTOMATION_KEY: randomBytes(32).toString("hex"), AUTOMATION_KEY_VERSION: "2", AUTOMATION_OLD_KEYS: `1:${env.AUTOMATION_KEY}` };
	expect(isOldBox(box, env)).toBe(false);
	expect(isOldBox(box, next)).toBe(true);
	expect(unseal(box, "a", next)).toBe("secret");
	expect(isOldBox(seal("secret", "a", next), next)).toBe(false);
	expect(code(() => unseal(box, "a", { ...next, AUTOMATION_OLD_KEYS: "" }))).toBe("sealed");
});

test("nothing is sealed with a missing or weak key", () => {
	for (const key of [undefined, "", "password", "a".repeat(63), randomBytes(16).toString("base64")]) {
		expect(hasSecretKey({ AUTOMATION_KEY: key })).toBe(false);
		expect(code(() => seal("x", "a", { AUTOMATION_KEY: key }))).toBe("noKey");
	}
});
