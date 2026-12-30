# Blog articles

One JSON file per article: `<topic>.json`, holding the English, French and Arabic versions (one
row of the `posts` table each, with its own slug). The files are the source of truth for the
articles published through migrations; the format is described in
`.claude/skills/xlsx-blog/references/bundle-schema.md`.

How a file becomes a published article:

1. `python3 .claude/skills/xlsx-blog/scripts/validate_bundle.py content/blog/<topic>.json`
2. `python3 .claude/skills/xlsx-blog/scripts/scaffold_migration.py content/blog/<topic>.json --doc "…"`
   writes `prisma/migrations/<timestamp>_blog_<topic>/migration.sql` and
   `src/content/blog/<topic>.test.js`.
3. `npx jest src/content/blog/<topic>.test.js`
4. Deploy: the container runs `prisma migrate deploy` at start-up, which publishes it.

To change an article, edit its file and generate a new migration with `--refresh`. Never edit a
migration that has already been applied (Prisma checks its checksum), and don't edit these
articles in the admin screen: the next refresh would overwrite the change.

The `xlsx-blog` Claude Code skill (`.claude/skills/xlsx-blog/`) runs the whole workflow: topic
research, writing, images, validation, migration, test and indexing.
