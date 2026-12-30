import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { catalogUrl, communityDragonPatch, readCatalog } from "./champions.ts";
import { Client } from "./client.ts";
import { writeContractEnds } from "./contract-ends.ts";
import { writeFreeAgents } from "./ex-pro-content.ts";
import { history } from "./history.ts";
import { writeHonours } from "./honour-files.ts";
import { internationals } from "./internationals.ts";
import { writeItemBuilds } from "./item-builds.ts";
import { writeLeagueFormats } from "./league-formats.ts";
import { writeLeagueLogos } from "./league-logos.ts";
import { writeLegends } from "./legend-content.ts";
import { writeLogos } from "./logos.ts";
import { nationalities } from "./nationality.ts";
import { writePastLogos } from "./past-logos.ts";
import { writePhotos } from "./photos.ts";
import { writePlayerCareers } from "./player-careers.ts";
import { honoursReport } from "./player-honours.ts";
import { writeRegionStyles } from "./region-styles.ts";
import { seasonOf } from "./season.ts";
import { secondDivisionSnapshot, snapshot } from "./snapshot.ts";
import { secondDivisionStaffRoles, staffRoles } from "./staff-acquire.ts";
import { skippedDivisions, staleLeagues } from "./summary.ts";
import { writeSummoners } from "./summoners.ts";
import { writeTimelines } from "./timelines.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));

/** Year of the six league snapshots: the season the international events share. */
async function snapshotSeason(dir: string) {
	const snapshots = await Promise.all(
		["cblol", "lck", "lcp", "lcs", "lec", "lpl"].map(async (league) =>
			JSON.parse(await readFile(join(dir, `${league}.json`), "utf8")),
		),
	);
	const season = seasonOf(snapshots);
	if (!season) throw new Error("The league snapshots have no season");
	return season;
}

function logStaff(
	result: Awaited<ReturnType<typeof staffRoles>>,
	label = "Staff",
) {
	console.error(
		`${label}: ${result.staff} people, ${result.roles} with a known role, ${result.nationalities} with a nationality`,
	);
}

try {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			"cache-dir": { type: "string" },
			season: { type: "string" },
			"max-attempts": { type: "string" },
			offline: { type: "boolean", default: false },
			through: { type: "string" },
			help: { type: "boolean", short: "h" },
		},
	});
	if (values.help) {
		console.log(
			"pnpm data:(snapshot|staff|contracts|logos|photos|leagues|league-formats|region-styles|internationals|timelines|summoners|items|legends|free-agents|honours) [--season <year> (legends)] [--offline] [--cache-dir <path>] [--max-attempts <n>]",
		);
	} else if (positionals[0] === "league-formats") {
		writeLeagueFormats();
	} else if (positionals[0] === "region-styles") {
		writeRegionStyles();
	} else {
		const cacheDir = resolve(
			values["cache-dir"] ??
				process.env.RIFT_LEGENDS_DATA_CACHE ??
				join(
					process.env.XDG_CACHE_HOME || join(homedir(), ".cache"),
					"rift-legends",
					"data-pipeline",
				),
		);
		const historyDir = resolve(
			process.env.RIFT_LEGENDS_HISTORY_CACHE ?? join(cacheDir, "history"),
		);
		const timelinesDir = resolve(
			process.env.RIFT_LEGENDS_TIMELINES_CACHE ?? join(cacheDir, "timelines"),
		);
		for (const dir of [cacheDir, historyDir, timelinesDir]) {
			const fromRoot = relative(root, dir);
			if (
				!isAbsolute(fromRoot) &&
				fromRoot !== ".." &&
				!fromRoot.startsWith(`..${sep}`)
			) {
				throw new Error(
					"The raw cache directory must be outside the repository",
				);
			}
		}
		const outputDir = join(root, "packages/core/content/real");
		const imageOptions = {
			cacheDir,
			outputDir,
			offline: values.offline,
			maxAttempts: Number(values["max-attempts"] ?? "5"),
			fetch: ((input, options) => {
				console.error(`Fetching ${new URL(String(input)).pathname}`);
				return fetch(input, options);
			}) satisfies typeof fetch,
		};
		if (positionals[0] === "legends") {
			const client = new Client({
				...imageOptions,
				cacheDir: join(historyDir, "legends"),
			});
			const season =
				values.season === undefined
					? await snapshotSeason(outputDir)
					: Number(values.season);
			const count = await writeLegends(client, cacheDir, outputDir, season);
			console.log(`${count} legends`);
			const careers = await writePlayerCareers(
				client.withCache(join(historyDir, "careers")),
				outputDir,
				season,
			);
			console.log(`${careers} player careers`);
		} else if (positionals[0] === "free-agents") {
			const own = new Client({
				...imageOptions,
				cacheDir: join(historyDir, "free-agents"),
			});
			const players = await writeFreeAgents(
				{
					own,
					careers: own.withCache(join(historyDir, "careers")),
					legends: own.withCache(join(historyDir, "legends")),
					dataDragon: own.withCache(cacheDir),
				},
				outputDir,
				await snapshotSeason(outputDir),
			);
			console.log(`${players.length} free agents`);
		} else if (positionals[0] === "honours") {
			const result = await writeHonours(
				new Client({ ...imageOptions, cacheDir: join(historyDir, "honours") }),
				outputDir,
				await snapshotSeason(outputDir),
			);
			for (const line of honoursReport(result)) console.log(line);
		} else if (positionals[0] === "photos") {
			const result = await writePhotos(imageOptions);
			console.log(
				`${result.photos} photos: ${result.photos - result.past} of ${result.players} players and ${result.past} more of past finals`,
			);
			for (const miss of result.unmatched)
				console.log(`unmatched ${miss.player}: ${miss.reason}`);
			for (const { player, reason } of result.kept)
				console.log(`kept the last photo of ${player}: ${reason}`);
			for (const player of result.unmeasured)
				console.log(`no head found: correct ${player} in photo-heads.ts`);
		} else if (positionals[0] === "timelines") {
			const season = await snapshotSeason(outputDir);
			const through = values.through ?? new Date().toISOString().slice(0, 10);
			if (!/^\d{4}-\d{2}-\d{2}$/.test(through))
				throw new Error("--through must be a UTC day (YYYY-MM-DD)");
			let fetched = 0;
			const result = await writeTimelines(
				imageOptions,
				season,
				through,
				new Client({
					...imageOptions,
					cacheDir: timelinesDir,
					fetch: (input, init) => {
						if (++fetched % 50 === 1)
							console.error(`Fetching timeline ${fetched}`);
						return fetch(input, init);
					},
				}),
			);
			console.log(`${result.games} games`, result.counts);
			// Timeline sides out of role order (re-mapped by CS) or that CS
			// could not place (their player detail is left out).
			console.log("Timeline sides by CS", result.oddities);
		} else if (positionals[0] === "summoners" || positionals[0] === "items") {
			const season = await snapshotSeason(outputDir);
			const through = values.through ?? new Date().toISOString().slice(0, 10);
			if (!/^\d{4}-\d{2}-\d{2}$/.test(through))
				throw new Error("--through must be a UTC day (YYYY-MM-DD)");
			const client = new Client({
				...imageOptions,
				fetch: (input, init) => {
					console.error(`Fetching ${new URL(String(input)).hostname}`);
					return fetch(input, init);
				},
			});
			const catalog = await client.get(catalogUrl, readCatalog);
			if (positionals[0] === "items") {
				const champions = JSON.parse(
					await readFile(join(outputDir, "champions/champions.json"), "utf8"),
				);
				const result = await writeItemBuilds(
					imageOptions,
					{ catalog, champions },
					season,
					through,
					communityDragonPatch,
					client,
				);
				console.log(
					`${result.builds} champion and role builds from ${result.rows} rows`,
				);
				for (const [name, rows] of result.unmatched)
					console.log(`unmatched item ${name}: ${rows} rows`);
				// Plan 46: more than 5 % of the rows with an unknown name is a source change.
				if (result.unmatchedRows * 20 > result.rows)
					console.warn(
						`Warning: ${result.unmatchedRows} of ${result.rows} rows have an item without id`,
					);
			} else {
				const result = await writeSummoners(
					imageOptions,
					catalog,
					season,
					through,
					communityDragonPatch,
					client,
				);
				console.log(
					`${result.pairs} champion and role pairs from ${result.rows} rows (${result.skipped} skipped)`,
				);
			}
		} else if (positionals[0] === "internationals") {
			const season = await snapshotSeason(outputDir);
			const result = await internationals(
				{
					...imageOptions,
					fetch: (input, init) => {
						console.error(
							`Fetching ${new URL(String(input)).searchParams.get("tables")}`,
						);
						return fetch(input, init);
					},
				},
				season,
			);
			console.log(
				`${result.matches} series in ${result.events.join(", ")} (${season})`,
			);
		} else if (positionals[0] === "staff") {
			const staffOptions = {
				...imageOptions,
				fetch: (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
					console.error(
						`Fetching ${new URL(String(input)).searchParams.get("tables")}`,
					);
					return fetch(input, init);
				},
			};
			logStaff(await staffRoles(staffOptions));
			logStaff(
				await secondDivisionStaffRoles(staffOptions),
				"Second-division staff",
			);
		} else if (positionals[0] === "contracts") {
			const result = await writeContractEnds(
				imageOptions,
				await snapshotSeason(outputDir),
			);
			console.log(
				`Contract ends: ${result.players} players and ${result.staff} staff of ${result.people} people`,
			);
		} else if (positionals[0] === "leagues") {
			const result = await writeLeagueLogos(imageOptions);
			console.log(`${result.logos} of ${result.total} league logos`);
			for (const miss of result.unmatched)
				console.log(`unmatched ${miss.id}: ${miss.reason}`);
		} else if (positionals[0] === "logos") {
			const result = await writeLogos(imageOptions);
			console.log(`${result.logos} of ${result.teams.length} logos`);
			for (const miss of result.unmatched)
				console.log(`unmatched ${miss.league} ${miss.team}: ${miss.reason}`);
			// After the present ones, which some past names show.
			const past = await writePastLogos(imageOptions);
			console.log(`${past.logos} logos of past clubs`);
			for (const { team, reason } of past.unmatched)
				console.log(`unmatched past club ${team}: ${reason}`);
		} else {
			const options = {
				cacheDir,
				outputDir,
				offline: values.offline,
				maxAttempts: Number(values["max-attempts"] ?? "5"),
				fetch: (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
					const url = new URL(String(input));
					const table = url.searchParams.get("tables");
					const label = table
						? `${table} (offset ${url.searchParams.get("offset")})`
						: (url.searchParams.get("prop") ?? url.hostname);
					console.error(`Fetching ${label}`);
					return fetch(input, init);
				},
			};
			const client = new Client(options);
			const result = await snapshot(
				options,
				client,
				client.withCache(historyDir),
			);
			const career = await history(
				{ ...options, cacheDir: historyDir, teamsCacheDir: cacheDir },
				client.withCache(historyDir),
			);
			console.error(
				`Career history: ${career.players} players, seasons ${career.years[0]}-${career.years.at(-1)}`,
			);
			const countries = await nationalities(
				options,
				client.withCache(options.cacheDir),
			);
			console.error(
				`Nationalities: ${countries.players} players${countries.unmapped.length ? `, unmapped: ${countries.unmapped.join(", ")}` : ""}`,
			);
			console.error(
				`Birth dates: ${countries.birthDates} of ${countries.ids} players`,
			);
			logStaff(await staffRoles(options, client.withCache(options.cacheDir)));
			const second = await secondDivisionSnapshot(
				options,
				client,
				client.withCache(historyDir),
			);
			if (second.skipped.length)
				console.error(skippedDivisions(second.skipped));
			if (second.vacancies.length) console.table(second.vacancies);
			logStaff(
				await secondDivisionStaffRoles(
					options,
					client.withCache(options.cacheDir),
				),
				"Second-division staff",
			);
			const stale = result.stale;
			if (stale.length) {
				const warning = staleLeagues(stale);
				console.error(warning);
				const file = process.env.RIFT_LEGENDS_SNAPSHOT_WARNINGS;
				if (file) await writeFile(file, `${warning}\n`);
			}
			console.table([...result.totals, ...second.totals]);
			console.log(
				JSON.stringify({
					bytes: result.bytes,
					secondDivisionBytes: second.bytes,
					...result.oddities,
				}),
			);
		}
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
