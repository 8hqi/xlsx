// Seeds the admin account. Safe to run again: it updates the existing user.
// Override the defaults with SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD.
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

async function main() {
	const email = (process.env.SEED_ADMIN_EMAIL || "admin@xlsx.com").trim().toLowerCase();
	const password = process.env.SEED_ADMIN_PASSWORD || "Password1234#";
	const hash = await bcrypt.hash(password, 10);

	const user = await prisma.user.upsert({
		where: { email },
		// bump sessionVersion so tokens issued with an older password stop working
		update: { password: hash, sessionVersion: { increment: 1 } },
		create: { username: "admin", email, password: hash },
	});
	console.log(`Seeded admin user #${user.id} (${user.email})`);
}

main()
	.catch((err) => {
		console.error(err);
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());
