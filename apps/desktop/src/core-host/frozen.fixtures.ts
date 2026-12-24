import { copyFileSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// The career file of every schema a release wrote, kept frozen in
// `packages/persistence/test/fixtures` (#968).

const fixtures = join(
	import.meta.dirname,
	"../../../../packages/persistence/test/fixtures",
);

/** Their names, oldest first. v1 is a toy file with no season: it is out. */
export const frozen = readdirSync(fixtures)
	.filter((name) => /^schema-v([2-9]|\d{2,})\.sql$/.test(name))
	.sort();

/** Writes a frozen career to `folder`, as the release that saved it did. */
export function placeFrozen(folder: string, name: string) {
	const path = join(folder, "loose.sqlite");
	const loose = new DatabaseSync(path);
	loose.exec("PRAGMA synchronous = OFF");
	loose.exec(readFileSync(join(fixtures, name), "utf8"));
	const { state } = loose.prepare("SELECT state FROM state").get() as {
		state: string;
	};
	loose.close();
	const { id } = JSON.parse(state) as { id: string };
	copyFileSync(path, join(folder, `${id}.sqlite`));
	return id;
}
