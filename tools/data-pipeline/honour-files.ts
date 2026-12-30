import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Client } from "./client.ts";
import { acquireHonours } from "./honour-queries.ts";
import { packHonours, starterYears } from "./packed-honours.ts";
import {
	buildPastTitles,
	parsePastTitles,
	pastTitlesText,
} from "./past-titles.ts";
import { buildPlayerHonours, parsePlayerHonours } from "./player-honours.ts";
import { provenanceOf, serializeRows } from "./queries.ts";

// `pnpm data:honours`: what each person of the content won, which counts for
// the economy, and every title with who played it, for the history alone.

/** The ids of each file of `dir`, without repeating any. */
async function peopleOf(dir: string, files: readonly string[]) {
	const lists = await Promise.all(
		files.map(async (file) => {
			const body = JSON.parse(await readFile(join(dir, file), "utf8"));
			const people: { id: string }[] = body.players ?? body;
			return people.map(({ id }) => id);
		}),
	);
	return [...new Set(lists.flat())];
}

/** Whoever is or can be in a career: the players, the staff and the legends. */
const careerFiles = ["players.json", "staff.json", "legends.json"];

/** Writes player-honours.json and past-titles.json in `outputDir`. */
export async function writeHonours(
	client: Client,
	outputDir: string,
	season: number,
) {
	const ids = await peopleOf(outputDir, careerFiles);
	const years = await acquireHonours(client, season);
	const honours = buildPlayerHonours(years, ids);
	const body = serializeRows({
		provenance: provenanceOf(client.queries),
		season,
		...packHonours(honours, starterYears(years, ids)),
	});
	parsePlayerHonours(body);
	const known = await peopleOf(outputDir, [...careerFiles, "free-agents.json"]);
	const titles = pastTitlesText(client, season, buildPastTitles(years, known));
	parsePastTitles(titles);
	await writeFile(join(outputDir, "player-honours.json"), body);
	await writeFile(join(outputDir, "past-titles.json"), titles);
	return honours;
}
