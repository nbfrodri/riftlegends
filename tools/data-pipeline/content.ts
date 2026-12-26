import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type RealSnapshot,
	realSnapshotSchema,
} from "@rift-legends/contracts/real-snapshot";
import { staffMember } from "@rift-legends/contracts/staff";
import { academies } from "./academies.ts";
import { parseBirthDates } from "./birthdate.ts";
import { buildClubYears } from "./club-years.ts";
import { withoutOccupied } from "./ex-pro-content.ts";
import { parseHistory } from "./history.ts";
import { parseLanePressure } from "./lane-pressure.ts";
import { occupiedIds } from "./legend-content.ts";
import { parseNationalities } from "./nationality.ts";
import { realNatures } from "./nature-scores.ts";
import { parseNatureTimelines } from "./nature-timelines.ts";
import { assignNatures, type ChampionTraits } from "./natures.ts";
import { assignPersonalities } from "./personalities.ts";
import { parsePlayerCareers } from "./player-careers.ts";
import { buildPlayerTeamContent } from "./player-team-content.ts";
import {
	leagues,
	secondDivisionDir,
	secondDivisionStaffFile,
	secondDivisions,
	snapshotFile,
} from "./scope.ts";
import { seasonOf } from "./season.ts";
import {
	buildSecondDivisionContent,
	secondDivisionPoints,
	type TopContent,
} from "./second-division-content.ts";
import { parseStaffRoles } from "./staff-acquire.ts";
import { buildStaff, staffTeams } from "./staff-content.ts";

const dir = fileURLToPath(
	new URL("../../packages/core/content/real/", import.meta.url),
);

/** The file's text, or `undefined` if it does not exist. */
const readOptional = (path: string) =>
	readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});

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
	const histories = new Map(
		parseHistory(
			await readFile(join(inputDir, "history.json"), "utf8"),
		).players.map((player) => [player.id, player]),
	);
	const careers = new Map(
		[...histories].map(([id, { seasons }]) => [id, seasons]),
	);
	const countryData = await readOptional(join(inputDir, "nationalities.json"));
	const nationalities =
		countryData === undefined ? [] : parseNationalities(countryData).players;
	const birthData = await readOptional(join(inputDir, "birthdates.json"));
	const birthDates =
		birthData === undefined ? [] : parseBirthDates(birthData).players;
	// Written by `pnpm data:timelines` (#903); without it lane pressure is estimated.
	const laneData = await readOptional(join(inputDir, "lane-pressure.json"));
	const { players, teams, provenance } = buildPlayerTeamContent(
		snapshots,
		careers,
		new Map(nationalities.map(({ id, country }) => [id, country])),
		undefined,
		new Map(birthDates.map(({ id, birthDate }) => [id, birthDate])),
		ofSeason(laneData ? parseLanePressure(laneData) : undefined),
	);
	// Written by `pnpm data:champions`: the kinds of a support's mains.
	const championData = await readOptional(
		join(inputDir, "champions/champions.json"),
	);
	const champions: (ChampionTraits & { id: string })[] =
		championData === undefined ? [] : JSON.parse(championData);
	const traits = new Map(champions.map((champion) => [champion.id, champion]));
	// Written by `pnpm data:timelines`: the 14:00 terms of the natures (plan 40).
	const natureData = await readOptional(
		join(inputDir, "nature-timelines.json"),
	);
	const measured = realNatures(
		snapshots,
		ofSeason(natureData ? parseNatureTimelines(natureData) : undefined),
		traits,
	);
	// Written by `pnpm data:legends`: without it only finals and this season count.
	const careerData = await readOptional(join(inputDir, "player-careers.json"));
	const clubCareers = careerData ? parsePlayerCareers(careerData).players : [];
	const withNatures = assignNatures(players, traits, measured);
	const withPersonalities =
		season === undefined
			? withNatures
			: assignPersonalities(withNatures, {
					season,
					snapshots,
					careers: new Map(clubCareers.map(({ id, years }) => [id, years])),
					histories,
				});
	// Written by `pnpm data:staff` (plan 29): without it the content has no staff.
	const staffData = await readOptional(join(inputDir, "staff-roles.json"));
	const staff =
		staffData === undefined || season === undefined
			? []
			: buildStaff(
					parseStaffRoles(staffData).staff,
					staffTeams(snapshots, teams, players),
					season,
				).map((row) => staffMember.parse(row));
	const files = {
		"players.json": serializeRows(withPersonalities),
		"teams.json": serializeRows(teams),
		"staff.json": serializeRows(staff),
		// Read apart from the content (#2052), so it is no part of its version.
		"club-years.json": serializeRows(
			season === undefined
				? []
				: buildClubYears(
						clubCareers,
						teams.map(({ id }) => id),
						season,
					),
		),
		"provenance.json": `${JSON.stringify(provenance, null, "\t")}\n`,
		...(await secondDivisionContent(
			inputDir,
			snapshots,
			{ players, teams, staff },
			traits,
		)),
	};
	// Written by `pnpm data:free-agents`: whoever has found a team leaves it.
	const freeAgents = await readOptional(join(inputDir, "free-agents.json"));
	if (freeAgents === undefined) return files;
	const occupied = await occupiedIds((file) => files[file]);
	return {
		...files,
		"free-agents.json": withoutOccupied(freeAgents, occupied.keys()),
	};
}

type TeamRow = { id: string; name: string; league: string; seed: number };

/**
 * Plan 53: the second divisions in files of their own, so the top content
 * keeps its bytes (D12). Without their snapshots the files are empty.
 */
async function secondDivisionContent(
	inputDir: string,
	topSnapshots: readonly RealSnapshot[],
	top: TopContent & {
		teams: readonly TeamRow[];
		staff: readonly { id: string }[];
	},
	traits: ReadonlyMap<string, ChampionTraits>,
) {
	const bodies = await Promise.all(
		secondDivisions.map(({ id }) =>
			readOptional(join(inputDir, secondDivisionDir, snapshotFile(id))),
		),
	);
	const snapshots = bodies.flatMap((body) =>
		body === undefined ? [] : [realSnapshotSchema.parse(JSON.parse(body))],
	);
	const points = secondDivisionPoints(topSnapshots, snapshots, top);
	const season = seasonOf(snapshots);
	const { players, teams } = buildSecondDivisionContent(
		snapshots,
		top,
		new Map(points.map((row) => [row.league, row.points])),
	);
	const staffData = await readOptional(join(inputDir, secondDivisionStaffFile));
	// The top leagues first: someone on a top staff stays there.
	const topStaff = new Set(top.staff.map(({ id }) => id));
	const staff =
		staffData === undefined || season === undefined
			? []
			: buildStaff(
					parseStaffRoles(staffData).staff.filter(
						({ id }) => !topStaff.has(id),
					),
					staffTeams(snapshots, teams, players),
					season,
				).map((row) => staffMember.parse(row));
	return {
		"second-division-players.json": serializeRows(
			assignNatures(players, traits, realNatures(snapshots, [], traits)),
		),
		"second-division-teams.json": serializeRows(teams),
		"second-division-staff.json": serializeRows(staff),
		"second-division-points.json": serializeRows(points),
		"academies.json": serializeRows(academies(teams, top.teams)),
	};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	for (const [file, body] of Object.entries(await buildContent()))
		await writeFile(join(dir, file), body);
}
