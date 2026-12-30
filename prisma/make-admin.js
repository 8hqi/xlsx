// Lets an existing account write the blog: npm run db:admin -- someone@example.com
// With --remove, takes that right back.
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
	const args = process.argv.slice(2);
	const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();
	if (!email) throw new Error("Usage: npm run db:admin -- someone@example.com [--remove]");
	const role = args.includes("--remove") ? "user" : "admin";
	const { count } = await prisma.user.updateMany({ where: { email }, data: { role } });
	if (count === 0) throw new Error(`No account has the address ${email}. Create it on the site first.`);
	console.log(`${email} is now: ${role}`);
}

main()
	.catch((err) => {
		console.error(err.message);
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());
