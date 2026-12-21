import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	type RealSnapshot,
	realSnapshotSchema,
} from "@rift-legends/contracts/real-snapshot";
import {
	type RealStaffRoles,
	realStaffRoles,
} from "@rift-legends/contracts/real-staff";
import { type CargoRow, Client, type ClientOptions } from "./client.ts";
import { domesticLeagues, internationalLeagues } from "./history.ts";
import { acquireNationalities } from "./nationality.ts";
import { person } from "./normalization.ts";
import { compare, inList } from "./queries.ts";
import {
	leagues,
	secondDivisionDir,
	secondDivisionStaffFile,
	secondDivisions,
	snapshotFile,
} from "./scope.ts";
import { seasonOf } from "./season.ts";
import { buildStaffSources, type StaffRows } from "./staff-roles.ts";

// Plan 29, D1–D2: `pnpm data:snapshot` (or `data:staff` alone) asks
// Leaguepedia for the staff of the published league snapshots and writes
// `staff-roles.json`. Every query filters by tournament, so no person's link
// reaches a URL, the cache or the provenance.

export const hashLink = (row: CargoRow) => ({
	...row,
	Link: row.Link ? person(row.Link).id : null,
});
const coaching = (role: string) => `${role} LIKE '%Coach%'`;

/** The four queries of the staff: roster places, roster changes, titles and people. */
export async function acquireStaff(
	client: Client,
	pages: readonly string[],
	/** Titles count up to the season before this one, as the players' record. */
	season: number,
): Promise<StaffRows> {
	const order = await client.cargo(
		"TournamentPlayers",
		"OverviewPage=Page,Link,N_PlayerInTeam=Order",
		`${inList("OverviewPage", pages)} AND ${coaching("Role")}`,
		"PageAndTeam,N_PlayerInTeam,_ID",
		{ cacheRow: hashLink },
	);
	const staffOf = `${inList("TP.OverviewPage", pages)} AND ${coaching("TP.Role")}`;
	const changes = await client.cargo(
		"TournamentPlayers=TP,RosterChanges=RC",
		"TP.Link=Link,RC.Team=Team,RC.Date_Sort=Date,RC.Direction=Direction,RC.Role=Role",
		staffOf,
		"TP.Link,RC.Date_Sort,RC.Team,RC.Direction,RC.Role",
		{
			join_on: "TP.Link=RC.Player",
			group_by: "TP.Link,RC.Team,RC.Date_Sort,RC.Direction,RC.Role",
			cacheRow: hashLink,
		},
	);
	const titles = await client.cargo(
		"TournamentPlayers=TP,TournamentPlayers=WP,TournamentResults=TR,Tournaments=T",
		"TP.Link=Link,T.OverviewPage=Page,T.League=League",
		`${staffOf} AND T.Year < '${season}' AND TR.Place_Number='1' AND T.IsOfficial='1' AND T.TournamentLevel='Primary' AND ${inList("T.League", [...domesticLeagues, ...internationalLeagues])} AND (T.IsPlayoffs='1' OR ${inList("T.League", internationalLeagues)})`,
		"TP.Link,T.OverviewPage",
		{
			join_on:
				"TP.Link=WP.Link,WP.PageAndTeam=TR.PageAndTeam,WP.OverviewPage=T.OverviewPage",
			group_by: "TP.Link,T.OverviewPage",
			cacheRow: hashLink,
		},
	);
	const people = await acquireNationalities(client, pages);
	return { order, changes, titles, people };
}

export type StaffRolesFile = RealStaffRoles;

export function serializeStaffRoles(file: StaffRolesFile) {
	const rows = file.staff.map((row) => `\t\t${JSON.stringify(row)}`);
	return `{\n\t"provenance": ${JSON.stringify(file.provenance)},\n\t"staff": ${rows.length ? `[\n${rows.join(",\n")}\n\t]` : "[]"}\n}\n`;
}

/** Reads staff-roles.json; throws on a malformed file or an unknown field. */
export const parseStaffRoles = (body: string): StaffRolesFile =>
	realStaffRoles.parse(JSON.parse(body));

const withoutDates = (file: StaffRolesFile) =>
	JSON.stringify({
		...file,
		provenance: {
			...file.provenance,
			retrievedAt: undefined,
			queries: file.provenance.queries.map(({ url }) => url),
		},
	});

/** Keeps the published bytes when only retrieval dates changed. */
export async function preserveStaffRoles(path: string, file: StaffRolesFile) {
	try {
		const existing = await readFile(path, "utf8");
		if (withoutDates(parseStaffRoles(existing)) === withoutDates(file))
			return existing;
	} catch {
		// Missing or unreadable: write the new one.
	}
	return serializeStaffRoles(file);
}

interface StaffOptions extends ClientOptions {
	/** Folder with the league snapshots; staff-roles.json is written next to them. */
	outputDir: string;
}

async function readSnapshots(paths: readonly string[]) {
	const read = (path: string) =>
		readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
			if (error.code !== "ENOENT") throw error;
		});
	const bodies = await Promise.all(paths.map(read));
	return bodies.flatMap((body) =>
		body === undefined ? [] : [realSnapshotSchema.parse(JSON.parse(body))],
	);
}

async function writeStaffRoles(
	options: StaffOptions,
	client: Client,
	snapshots: readonly RealSnapshot[],
	file: string,
) {
	const pages = snapshots
		.flatMap((snapshot) => snapshot.tournaments.map(({ id }) => id))
		.sort(compare);
	const season = seasonOf(snapshots);
	if (!season) throw new Error("The league snapshots have no season");
	const staff = buildStaffSources(
		snapshots,
		await acquireStaff(client, pages, season),
	);
	const roles: StaffRolesFile = {
		provenance: {
			source: "Leaguepedia",
			domain: "lol.fandom.com",
			retrievedAt: [...client.queries.values()].sort(compare).at(-1) ?? "",
			licence: "CC BY-SA 3.0",
			attribution:
				"Datos normalizados de los colaboradores de Leaguepedia (https://lol.fandom.com/wiki/Leaguepedia), CC BY-SA 3.0 Unported.",
			queries: [...client.queries]
				.sort(([a], [b]) => compare(a, b))
				.map(([url, retrievedAt]) => ({ url, retrievedAt })),
		},
		staff,
	};
	const path = join(options.outputDir, file);
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, await preserveStaffRoles(path, roles));
	return {
		staff: staff.length,
		roles: staff.filter(({ role }) => role).length,
		nationalities: staff.filter(({ nationality }) => nationality).length,
	};
}

/** The staff of the six top leagues, in `staff-roles.json`. */
export async function staffRoles(
	options: StaffOptions,
	client = new Client(options),
) {
	const snapshots = await readSnapshots(
		leagues.map(({ id }) => join(options.outputDir, snapshotFile(id))),
	);
	if (snapshots.length !== leagues.length)
		throw new Error("A top league snapshot is missing");
	return writeStaffRoles(options, client, snapshots, "staff-roles.json");
}

/**
 * The staff of the second divisions (plan 53, D10), in its own file and with
 * its own provenance, so the top file keeps its bytes.
 */
export async function secondDivisionStaffRoles(
	options: StaffOptions,
	client = new Client(options),
) {
	const snapshots = await readSnapshots(
		secondDivisions.map(({ id }) =>
			join(options.outputDir, secondDivisionDir, snapshotFile(id)),
		),
	);
	return writeStaffRoles(options, client, snapshots, secondDivisionStaffFile);
}
