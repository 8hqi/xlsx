// Guards the request proxy against reaching the server's own network (SSRF).
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent, fetch } from "undici";

const v4ToInt = (ip) => ip.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;

const V4_BLOCKED = [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.0.0.0", 24],
	["192.168.0.0", 16],
	["198.18.0.0", 15],
	["224.0.0.0", 4],
	["240.0.0.0", 4],
].map(([base, bits]) => [v4ToInt(base), bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0]);

/** true for loopback, private, link-local, multicast and other non public addresses */
export function isPrivateAddress(ip) {
	const version = isIP(ip);
	if (version === 4) {
		const n = v4ToInt(ip);
		return V4_BLOCKED.some(([base, mask]) => ((n & mask) >>> 0) === base);
	}
	if (version === 6) {
		const lower = ip.toLowerCase();
		const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
		if (mapped) return isPrivateAddress(mapped[1]);
		// public addresses are all in 2000::/3. This leaves out loopback, private and link-local ones, and those
		// holding an IPv4 address: new URL() writes [::ffff:127.0.0.1] as [::ffff:7f00:1]
		if (!/^[23][\da-f]{3}:/.test(lower)) return true;
		// tunnels to an IPv4 address (Teredo 2001::/32, 6to4 2002::/16) and documentation (2001:db8::/32)
		return /^2002:/.test(lower) || /^2001:(0{0,4}:|0?db8:)/.test(lower);
	}
	return true;
}

const failure = (code) => Object.assign(new Error(code), { code });

/** The addresses of a host. Throws when one of them must not be reached ("privateAddress"), or none is found ("dnsFailed"). */
export async function publicAddresses(hostname) {
	const host = hostname.replace(/^\[|\]$/g, "");
	const version = isIP(host);
	const addresses = version ? [{ address: host, family: version }] : await lookup(host, { all: true }).catch(() => []);
	if (addresses.length === 0) throw failure("dnsFailed");
	if (addresses.some((a) => isPrivateAddress(a.address))) throw failure("privateAddress");
	return addresses;
}

// Resolves the name for the connection itself: the address that is checked is the one connected to. Checking first and
// letting fetch resolve the name again would let a DNS server give a public address, then a private one.
export function checkedLookup(hostname, options, callback) {
	publicAddresses(hostname).then(
		(addresses) => (options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family)),
		callback);
}

const dispatcher = new Agent({ connect: { lookup: checkedLookup } });

/**
 * fetch, for addresses given by a user: only reaches public ones, and follows no redirect.
 * @throws {{ code: "privateAddress"|"dnsFailed" }} or what fetch throws
 */
export async function fetchPublic(url, options) {
	// an address written as numbers is connected to without a lookup
	await publicAddresses(new URL(url).hostname);
	try {
		return await fetch(url, { ...options, redirect: "manual", dispatcher });
	} catch (e) {
		if (["privateAddress", "dnsFailed"].includes(e.cause?.code)) throw e.cause;
		throw e;
	}
}
