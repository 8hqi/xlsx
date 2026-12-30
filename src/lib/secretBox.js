// Encrypts the few secrets kept in the database (the access given to an automatic update), with AES-256-GCM.
// The key is only in the environment: AUTOMATION_KEY, 32 bytes. A copy of the database alone gives nothing away.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const failure = (code) => Object.assign(new Error(code), { code });

/** 32 bytes written in hexadecimal or in base64, or null. */
function readKey(text) {
	const value = String(text ?? "").trim();
	if (/^[\da-f]{64}$/i.test(value)) return Buffer.from(value, "hex");
	if (!/^[\w+/-]{43}=?$/.test(value)) return null;
	const bytes = Buffer.from(value, "base64");
	return bytes.length === 32 ? bytes : null;
}

const currentVersion = (env) => {
	const version = String(env.AUTOMATION_KEY_VERSION || "1").trim();
	return /^\d{1,6}$/.test(version) ? version : null;
};

/** The key of a version: the current one, or one of AUTOMATION_OLD_KEYS ("1:<key>,2:<key>"). */
function keyOf(version, env) {
	if (version === currentVersion(env)) return readKey(env.AUTOMATION_KEY);
	for (const entry of String(env.AUTOMATION_OLD_KEYS ?? "").split(",")) {
		const [name, ...key] = entry.trim().split(":");
		if (name === version) return readKey(key.join(":"));
	}
	return null;
}

export const hasSecretKey = (env = process.env) => currentVersion(env) !== null && readKey(env.AUTOMATION_KEY) !== null;

/**
 * @param {string} text
 * @param {string} owner the record it belongs to: the box opens for no other one, so it can't be copied to another row
 * @returns {string} "<key version>.<nonce>.<tag>.<encrypted>"
 * @throws {{ code: "noKey" }}
 */
export function seal(text, owner, env = process.env) {
	if (!hasSecretKey(env)) throw failure("noKey");
	const version = currentVersion(env);
	const nonce = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", keyOf(version, env), nonce, { authTagLength: 16 });
	cipher.setAAD(Buffer.from(`${version}:${owner}`));
	const sealed = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
	return [version, ...[nonce, cipher.getAuthTag(), sealed].map((part) => part.toString("base64url"))].join(".");
}

/** @throws {{ code: "sealed" }} when it was changed, belongs to another record, or its key is gone */
export function unseal(box, owner, env = process.env) {
	const [version, ...parts] = String(box).split(".");
	const key = keyOf(version, env);
	const [nonce, tag, sealed] = parts.map((part) => Buffer.from(part, "base64url"));
	if (!key || parts.length !== 3 || nonce.length !== 12 || tag.length !== 16) throw failure("sealed");
	try {
		const decipher = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
		decipher.setAAD(Buffer.from(`${version}:${owner}`));
		decipher.setAuthTag(tag);
		return Buffer.concat([decipher.update(sealed), decipher.final()]).toString("utf8");
	} catch {
		throw failure("sealed");
	}
}

/** true for a box made with a key that has been replaced since: it should be sealed again. */
export const isOldBox = (box, env = process.env) => String(box).split(".")[0] !== currentVersion(env);
