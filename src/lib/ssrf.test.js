import http from "node:http";
import { lookup } from "node:dns/promises";
import { fetchPublic } from "./ssrf";

jest.mock("node:dns/promises", () => ({ lookup: jest.fn() }));

const PUBLIC = [{ address: "93.184.216.34", family: 4 }];
const LOCAL = [{ address: "127.0.0.1", family: 4 }];
let server, port, hits;
beforeAll(async () => {
	server = http.createServer((_, res) => { hits++; res.end("secret"); });
	await new Promise((done) => server.listen(0, "127.0.0.1", done));
	port = server.address().port;
});
afterAll(() => new Promise((done) => server.close(done)));
beforeEach(() => { hits = 0; lookup.mockReset(); });

test("a name that becomes private after the first check is not reached", async () => {
	lookup.mockResolvedValueOnce(PUBLIC).mockResolvedValue(LOCAL);
	await expect(fetchPublic(`http://rebind.test:${port}/`)).rejects.toMatchObject({ code: "privateAddress" });
	expect(lookup).toHaveBeenCalledTimes(2);
	expect(hits).toBe(0);
});

test("private from the start: by name, by number, or one address among others", async () => {
	lookup.mockResolvedValueOnce(LOCAL).mockResolvedValueOnce([...PUBLIC, ...LOCAL]);
	for (const host of ["a.test", "b.test", "127.0.0.1", "2130706433", "[::1]", "[::ffff:127.0.0.1]"]) {
		await expect(fetchPublic(`http://${host}:${port}/`)).rejects.toMatchObject({ code: "privateAddress" });
	}
	expect(hits).toBe(0);
});

test("a name that doesn't exist", async () => {
	lookup.mockRejectedValue(Object.assign(new Error(), { code: "ENOTFOUND" }));
	await expect(fetchPublic("http://nowhere.test/")).rejects.toMatchObject({ code: "dnsFailed" });
});
