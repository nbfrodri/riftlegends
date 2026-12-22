import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type ContractEnd,
	type RealContractEnds,
	realContractEnds,
} from "@rift-legends/contracts/real-contract-ends";
import { type CargoRow, Client, type ClientOptions } from "./client.ts";
import { hashLink, idResolver } from "./normalization.ts";
import { batches, compare, inList, teamKey } from "./queries.ts";

// Plan 30, C3 (#1609): `pnpm data:contracts` asks Leaguepedia, which copies
// Riot's Global Contract Database, when each contract of the generated
// content ends. The queries filter by date and by team, so no person's link
// reaches a URL, the cache or the provenance.

interface Person {
	readonly id: string;
	readonly team: string;
}

/**
 * The last season a contract covers. They end in November, after Worlds; an
 * end in January closes the season before. Some only have a text, such as
 * "Day After Worlds 2027".
 */
export function lastSeason({ End, Text }: CargoRow) {
	const [, year, month] = /^(\d{4})-(\d{2})/.exec(End ?? "") ?? [];
	if (year) return Number(year) - (month === "01" ? 1 : 0);
	const written = /\b20\d{2}\b/.exec(Text ?? "")?.[0];
	return written ? Number(written) : undefined;
}

/** The contracts still in force in `season` and the other names of `teams`. */
export async function acquireContractEnds(
	client: Client,
	teams: readonly string[],
	season: number,
) {
	const rows = await client.cargo(
		"Contracts",
		"Player=Link,Team,ContractEnd=End,ContractEndText=Text",
		`IsRemoval='0' AND (ContractEnd>='${season}-02-01' OR ContractEndText LIKE '%20%')`,
		"Player,Team,ContractEnd,ContractEndText,_ID",
		{ cacheRow: hashLink },
	);
	const redirects: CargoRow[] = [];
	for (const batch of batches([...teams].sort(compare), 30))
		redirects.push(
			...(await client.cargo(
				"TeamRedirects",
				"AllName,_pageName=Page",
				inList("_pageName", batch),
				"AllName,_pageName,_ID",
			)),
		);
	return { rows, redirects };
}

interface ContractSource {
	readonly season: number;
	readonly rows: readonly CargoRow[];
	readonly redirects: readonly CargoRow[];
	readonly academies: readonly { club: string; academy: string }[];
}

/**
 * The latest end of each person with their team. The contract may be filed
 * under the club of an academy, or the other way round: it is the same one.
 */
export function buildContractEnds(
	people: readonly Person[],
	{ season, rows, redirects, academies }: ContractSource,
): ContractEnd[] {
	const pages = new Map(
		redirects.flatMap(({ AllName, Page }) =>
			AllName && Page ? [[teamKey(AllName), teamKey(Page)]] : [],
		),
	);
	const resolve = idResolver(people.map(({ id }) => id));
	const latest = new Map<string, number>();
	for (const row of rows) {
		const id = row.Link ? resolve(row.Link) : undefined;
		const until = lastSeason(row);
		if (!id || !row.Team || until === undefined || until < season) continue;
		const team = teamKey(row.Team);
		const key = JSON.stringify([id, pages.get(team) ?? team]);
		latest.set(key, Math.max(until, latest.get(key) ?? until));
	}
	const partners = new Map(
		academies.flatMap(({ club, academy }) => [
			[club, academy],
			[academy, club],
		]),
	);
	return people
		.flatMap(({ id, team }) => {
			const endWith = (name: string | undefined) =>
				name && latest.get(JSON.stringify([id, teamKey(name)]));
			const untilSeason = endWith(team) || endWith(partners.get(team));
			return untilSeason ? [{ id, team, untilSeason }] : [];
		})
		.sort((a, b) => compare(a.id, b.id) || compare(a.team, b.team));
}

const lines = (rows: readonly ContractEnd[]) =>
	rows.length
		? `[\n${rows.map((row) => `\t\t${JSON.stringify(row)}`).join(",\n")}\n\t]`
		: "[]";

const serialize = ({ provenance, players, staff }: RealContractEnds) =>
	`{\n\t"provenance": ${JSON.stringify(provenance)},\n\t"players": ${lines(players)},\n\t"staff": ${lines(staff)}\n}\n`;

const withoutDates = ({ provenance, ...ends }: RealContractEnds) =>
	JSON.stringify({
		...ends,
		provenance: {
			...provenance,
			retrievedAt: "",
			queries: provenance.queries.map(({ url }) => url),
		},
	});

/** The published bytes when only the retrieval dates changed. */
async function publishedBytes(path: string, file: RealContractEnds) {
	try {
		const body = await readFile(path, "utf8");
		const published = realContractEnds.parse(JSON.parse(body));
		if (withoutDates(published) === withoutDates(file)) return body;
	} catch {
		// Missing or unreadable: write the new one.
	}
	return serialize(file);
}

interface ContractOptions extends ClientOptions {
	/** Folder of the generated content, where contract-ends.json is written. */
	outputDir: string;
}

/** Writes `contract-ends.json` for the people of the generated content. */
export async function writeContractEnds(
	options: ContractOptions,
	season: number,
) {
	const read = async (name: string) =>
		JSON.parse(await readFile(join(options.outputDir, name), "utf8"));
	const players: Person[] = [
		...(await read("players.json")),
		...(await read("second-division-players.json")),
	];
	const staff: Person[] = [
		...(await read("staff.json")),
		...(await read("second-division-staff.json")),
	];
	const academies = await read("academies.json");
	const teams = new Set([...players, ...staff].map(({ team }) => team));
	const client = new Client(options);
	const source = {
		...(await acquireContractEnds(client, [...teams], season)),
		season,
		academies,
	};
	const queries = [...client.queries]
		.sort(([a], [b]) => compare(a, b))
		.map(([url, retrievedAt]) => ({ url, retrievedAt }));
	const file: RealContractEnds = {
		provenance: {
			source: "Leaguepedia",
			domain: "lol.fandom.com",
			retrievedAt: [...client.queries.values()].sort(compare).at(-1) ?? "",
			licence: "CC BY-SA 3.0",
			attribution:
				"Datos normalizados de los colaboradores de Leaguepedia (https://lol.fandom.com/wiki/Leaguepedia), CC BY-SA 3.0 Unported.",
			queries,
		},
		players: buildContractEnds(players, source),
		staff: buildContractEnds(staff, source),
	};
	const path = join(options.outputDir, "contract-ends.json");
	await writeFile(path, await publishedBytes(path, file));
	return {
		players: file.players.length,
		staff: file.staff.length,
		people: players.length + staff.length,
	};
}
