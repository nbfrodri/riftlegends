import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	AWARD_KINDS,
	type AwardKind,
	type HonourCompetition,
	type RealPlayerHonours,
	realPlayerHonours,
} from "@rift-legends/contracts/real-player-honours";
import type { CargoRow, Client } from "./client.ts";
import { type Competition, competitionsOf } from "./competitions.ts";
import {
	acquireHonours,
	type HonourYear,
	tournamentMvpNames,
} from "./honour-queries.ts";
import { awardKind, seasonAwardPages } from "./honours.ts";
import { honourPlayers, packHonours, starterYears } from "./packed-honours.ts";
import { compare, provenanceOf, serializeRows, teamKey } from "./queries.ts";

interface InCompetition extends Pick<HonourCompetition, "year" | "event"> {
	competition: string;
}
/** The team has its name of that time, like the clubs of the careers. */
export interface Placing extends InCompetition {
	team: string;
}
interface Award extends InCompetition {
	award: AwardKind;
}
interface PlayerHonours {
	id: string;
	titles: Placing[];
	lostFinals: Placing[];
	awards: Award[];
}

type PlayerOf = (row: CargoRow) => string | undefined;

const honourOf = ({ year, event, name }: Competition) => ({
	year,
	event,
	competition: name,
});

/** Who played a game of the competition for the team. */
function playersOf(
	{ phases }: Competition,
	team: string | undefined,
	played: readonly CargoRow[],
) {
	if (!team) return [];
	return played.filter(
		(row) =>
			phases.includes(row.Phase ?? "") &&
			teamKey(row.Team ?? "") === teamKey(team),
	);
}

/** The awards of a competition; one filed under two of its phases counts once. */
function awardsOf(
	competition: Competition,
	awards: readonly CargoRow[],
	playerOf: PlayerOf,
) {
	// `honours.ts` reads the page of the award as `Page`, here the player's.
	const paged = awards.map((row) => ({ ...row, Page: row.Phase ?? null }));
	const seasonPages = seasonAwardPages(paged);
	const given = new Map<string, { id: string; award: Award }>();
	awards.forEach((row, index) => {
		const id = playerOf(row);
		const kind = tournamentMvpNames.includes(row.Display ?? "")
			? "finalsMvp"
			: awardKind(paged[index] ?? row, seasonPages);
		if (id && kind && competition.phases.includes(row.Phase ?? ""))
			given.set(`${kind} ${id}`, {
				id,
				award: { ...honourOf(competition), award: kind },
			});
	});
	const order = ({ award }: { award: Award }) =>
		AWARD_KINDS.indexOf(award.award);
	return [...given.values()].sort((a, b) => order(a) - order(b));
}

/** People, not links: one can play under two. */
const peopleIn = (rows: readonly CargoRow[]) =>
	new Set(rows.map(({ Page, Link }) => Page ?? Link)).size;

/** A competition with how many players of its finalists are on record. */
interface Coverage extends Competition {
	champions: number;
	finalists: number;
}

/**
 * What a competition gives to the players of the content. A player of both
 * finalists, after a transfer, only has the title.
 */
function resultOf(
	competition: Competition,
	{ played, awards }: HonourYear,
	playerOf: PlayerOf,
) {
	const { champion, runnerUp } = competition;
	const won = playersOf(competition, champion, played);
	const lost = playersOf(competition, runnerUp, played);
	const idsOf = (rows: readonly CargoRow[]) =>
		new Set(rows.flatMap((row) => playerOf(row) ?? []));
	const winners = idsOf(won);
	const place = (team = "") => ({ ...honourOf(competition), team });
	return {
		coverage: {
			...competition,
			champions: peopleIn(won),
			finalists: peopleIn(lost),
		} satisfies Coverage,
		titles: [...winners].map((id) => ({ id, placing: place(champion) })),
		lostFinals: [...idsOf(lost)]
			.filter((id) => !winners.has(id))
			.map((id) => ({ id, placing: place(runnerUp) })),
		awards: awardsOf(competition, awards, playerOf),
	};
}

/** Titles, lost finals and awards of each player of `ids`, in the order they came. */
export function buildPlayerHonours(
	years: readonly HonourYear[],
	ids: readonly string[],
) {
	const playerOf = honourPlayers(years, ids);
	const results = years.flatMap((rows) =>
		competitionsOf(rows.phases, rows.places)
			.sort((a, b) => compare(a.ends, b.ends) || compare(a.name, b.name))
			.map((competition) => resultOf(competition, rows, playerOf)),
	);
	const honours = new Map<string, PlayerHonours>(
		ids.map((id) => [id, { id, titles: [], lostFinals: [], awards: [] }]),
	);
	for (const { titles, lostFinals, awards } of results) {
		for (const { id, placing } of titles) honours.get(id)?.titles.push(placing);
		for (const { id, placing } of lostFinals)
			honours.get(id)?.lostFinals.push(placing);
		for (const { id, award } of awards) honours.get(id)?.awards.push(award);
	}
	return {
		players: [...honours.values()]
			.filter(
				(row) => row.titles.length + row.lostFinals.length + row.awards.length,
			)
			.sort((a, b) => compare(a.id, b.id)),
		coverage: results.map(({ coverage }) => coverage),
	};
}

/** What the file holds, and by name what Leaguepedia does not record. */
export function honoursReport({
	players,
	coverage,
}: ReturnType<typeof buildPlayerHonours>) {
	const count = (key: "titles" | "lostFinals" | "awards") =>
		players.reduce((sum, player) => sum + player[key].length, 0);
	const names = (rows: readonly Coverage[]) =>
		`${rows.length}${rows.length ? ` (${rows.map(({ name }) => name).join(", ")})` : ""}`;
	return [
		`${players.length} players: ${count("titles")} titles, ${count("lostFinals")} lost finals, ${count("awards")} awards`,
		`${coverage.length} competitions; without a final on record: ${names(coverage.filter(({ champion }) => !champion))}`,
		`Finalists with fewer than five players on record: ${names(coverage.filter((row) => (row.champion && row.champions < 5) || (row.runnerUp && row.finalists < 5)))}`,
	];
}

/** Reads player-honours.json; throws on a malformed file or an unknown field. */
export const parsePlayerHonours = (body: string): RealPlayerHonours =>
	realPlayerHonours.parse(JSON.parse(body));

/** Whoever is or can be in a career: the players, the staff and the legends. */
async function peopleOf(dir: string) {
	const read = async (file: string) =>
		JSON.parse(await readFile(join(dir, `${file}.json`), "utf8"));
	const people: { id: string }[] = [
		...(await read("players")),
		...(await read("staff")),
		...(await read("legends")).players,
	];
	return [...new Set(people.map(({ id }) => id))];
}

/** Writes player-honours.json for the people of `outputDir`. */
export async function writePlayerHonours(
	client: Client,
	outputDir: string,
	season: number,
) {
	const ids = await peopleOf(outputDir);
	const years = await acquireHonours(client, season);
	const honours = buildPlayerHonours(years, ids);
	const body = serializeRows({
		provenance: provenanceOf(client.queries),
		season,
		...packHonours(honours, starterYears(years, ids)),
	});
	parsePlayerHonours(body);
	await writeFile(join(outputDir, "player-honours.json"), body);
	return honours;
}
