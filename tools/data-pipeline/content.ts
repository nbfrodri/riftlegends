import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { realSnapshotSchema } from "@rift-legends/contracts/real-snapshot";
import { staffMember } from "@rift-legends/contracts/staff";
import { parseBirthDates } from "./birthdate.ts";
import { parseHistory } from "./history.ts";
import { parseLanePressure } from "./lane-pressure.ts";
import { parseNationalities } from "./nationality.ts";
import { realNatures } from "./nature-scores.ts";
import { parseNatureTimelines } from "./nature-timelines.ts";
import { assignNatures, type ChampionTraits } from "./natures.ts";
import { buildPlayerTeamContent } from "./player-team-content.ts";
import { leagues } from "./scope.ts";
import { seasonOf } from "./season.ts";
import { parseStaffRoles } from "./staff-acquire.ts";
import { buildStaff, staffTeams } from "./staff-content.ts";

const dir = fileURLToPath(
	new URL("../../packages/core/content/real/", import.meta.url),
);

/** One compact line per player and team keeps the diffs small. */
export function serializeRows(rows: readonly unknown[]) {
	return `[\n${rows.map((row) => `\t${JSON.stringify(row)}`).join(",\n")}\n]\n`;
}

export async function buildContent(inputDir = dir) {
	const snapshots = await Promise.all(
		leagues.map(async ({ id }) =>
			realSnapshotSchema.parse(
				JSON.parse(
					await readFile(join(inputDir, `${id.toLowerCase()}.json`), "utf8"),
				),
			),
		),
	);
	// Timeline figures of another season than the snapshot are stale: left out.
	const season = seasonOf(snapshots);
	const ofSeason = <Row>(
		file: { provenance: { season: number }; players: Row[] } | undefined,
	) => (file && file.provenance.season === season ? file.players : []);
	const careers = new Map(
		parseHistory(
			await readFile(join(inputDir, "history.json"), "utf8"),
		).players.map(({ id, seasons }) => [id, seasons]),
	);
	const countryData = await readFile(
		join(inputDir, "nationalities.json"),
		"utf8",
	).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
	const nationalities =
		countryData === undefined ? [] : parseNationalities(countryData).players;
	const birthData = await readFile(
		join(inputDir, "birthdates.json"),
		"utf8",
	).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
	const birthDates =
		birthData === undefined ? [] : parseBirthDates(birthData).players;
	// Written by `pnpm data:timelines` (#903); without it lane pressure is estimated.
	const laneData = await readFile(
		join(inputDir, "lane-pressure.json"),
		"utf8",
	).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
	const { players, teams, provenance } = buildPlayerTeamContent(
		snapshots,
		careers,
		new Map(nationalities.map(({ id, country }) => [id, country])),
		undefined,
		new Map(birthDates.map(({ id, birthDate }) => [id, birthDate])),
		ofSeason(laneData ? parseLanePressure(laneData) : undefined),
	);
	// Written by `pnpm data:champions`: the kinds of a support's mains.
	const championData = await readFile(
		join(inputDir, "champions/champions.json"),
		"utf8",
	).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
	const champions: (ChampionTraits & { id: string })[] =
		championData === undefined ? [] : JSON.parse(championData);
	const traits = new Map(champions.map((champion) => [champion.id, champion]));
	// Written by `pnpm data:timelines`: the 14:00 terms of the natures (plan 40).
	const natureData = await readFile(
		join(inputDir, "nature-timelines.json"),
		"utf8",
	).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
	const measured = realNatures(
		snapshots,
		ofSeason(natureData ? parseNatureTimelines(natureData) : undefined),
		traits,
	);
	// Written by `pnpm data:staff` (plan 29): without it the content has no staff.
	const staffData = await readFile(
		join(inputDir, "staff-roles.json"),
		"utf8",
	).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
	const staff =
		staffData === undefined || season === undefined
			? []
			: buildStaff(
					parseStaffRoles(staffData).staff,
					staffTeams(snapshots, teams, players),
					season,
				).map((row) => staffMember.parse(row));
	return {
		"players.json": serializeRows(assignNatures(players, traits, measured)),
		"teams.json": serializeRows(teams),
		"staff.json": serializeRows(staff),
		"provenance.json": `${JSON.stringify(provenance, null, "\t")}\n`,
	};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	for (const [file, body] of Object.entries(await buildContent()))
		await writeFile(join(dir, file), body);
}
