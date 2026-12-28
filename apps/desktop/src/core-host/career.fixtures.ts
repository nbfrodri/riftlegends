import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CONTRACT_VERSION, type PreviousSeason } from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	loadRealCareerContent,
	packagedDraftContent,
	packagedMatchContent,
} from "@rift-legends/core";
import type { CareerStore } from "@rift-legends/persistence";
import { afterEach } from "vitest";
import {
	draftTurn,
	type forgeAt,
	shortLeague,
} from "../../../../packages/core/career/career.fixtures";
import { tempRoot } from "../../../../packages/persistence/test/toy";
import { createCoreHost } from "./host";

// Career sessions driven through the host's messages, as the renderer sends
// them, with each career in a real SQLite file of a temporary folder.

export type Fact = Record<string, unknown> & {
	type: string;
	position: number;
};
type Result = ReturnType<
	ReturnType<typeof createCoreHost>["receive"]
>["result"];

const GAME_VERSION = "0.1.0-test";

const fictional = () => ({
	content: packagedDraftContent,
	match: packagedMatchContent,
	version: CONTENT_VERSION,
});

/** The fictional content with its first `teams` teams: a shorter season. */
const fictionalLeagueOf = (teams: number) => () => ({
	...fictional(),
	match: shortLeague(teams),
});

/** Packaged sets that fail: a career read back must use its own copy (P6). */
const missing = () => {
	throw new Error("The packaged content was loaded");
};

/**
 * A folder of careers per test and the hosts that use it, which a restart of
 * the core closes. Everything is closed and removed after each test.
 */
export function careerFolder() {
	let dir: string | undefined;
	const hosts: ReturnType<typeof createCoreHost>[] = [];
	afterEach(async () => {
		const closed = hosts.splice(0);
		for (const host of closed) host.close();
		// A copy that was writing when its career closed goes on (#1429).
		await Promise.all(closed.map((host) => host.settled()));
		// On Windows a copy dropped by a close holds its file until the event
		// loop runs again: the retries must not block it, as `rmSync` does.
		if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 10 });
		dir = undefined;
	});
	const folder = () => {
		dir ??= mkdtempSync(join(tempRoot(), "rift-careers-"));
		return dir;
	};
	/**
	 * A host on the folder; `packaged: false` gives it no content to load,
	 * `previousSeason` adds the last real season to the fictional set, `real`
	 * lets it load the real set, `league` keeps that many fictional teams and
	 * `fictional` replaces their set.
	 */
	const host = ({
		packaged = true,
		previousSeason,
		real = false,
		league,
		fictional: replaced,
	}: {
		packaged?: boolean;
		previousSeason?: PreviousSeason;
		real?: boolean;
		league?: number;
		fictional?: ReturnType<typeof forgeAt>;
	} = {}) => {
		const created = createCoreHost({
			careers: folder(),
			gameVersion: GAME_VERSION,
			content: packaged
				? {
						fictional: () => ({
							...(
								replaced ?? (league ? fictionalLeagueOf(league) : fictional)
							)(),
							...(previousSeason && { previousSeason }),
						}),
						real: real ? loadRealCareerContent : missing,
					}
				: { fictional: missing, real: missing },
		});
		hosts.push(created);
		return created;
	};
	return { folder, host };
}

/** A session of `module` on `host`, which keeps track of its position. */
export function client(
	host: ReturnType<typeof createCoreHost>,
	module = "career",
) {
	let id = 1;
	const opened = host.receive({ id: id++, op: "open", module }).result;
	if (!opened.ok || !("sessionId" in opened))
		throw new Error("could not open a session");
	const { sessionId } = opened;
	let position = 0;

	const message = (op: "send" | "query", body: object) =>
		host.receive({
			id: id++,
			op,
			body: JSON.stringify({ v: CONTRACT_VERSION, sessionId, ...body }),
		}).result;

	/**
	 * The host's answer to a request of the career library (plan 28), which
	 * may wait for the copies a career is writing (#809).
	 */
	const library = async (request: unknown) =>
		(
			await host.handle({
				id: id++,
				op: "library",
				body: JSON.stringify(request),
			})
		).result;
	/** The host's answer, accepted or not; it moves the position when accepted. */
	const attempt = (kind: string, payload: object, at = position): Result => {
		const result = message("send", { kind, expectedPosition: at, payload });
		if (result.ok && "position" in result) position = result.position;
		return result;
	};
	const send = (kind: string, payload: object): Fact[] => {
		const result = attempt(kind, payload);
		if (!result.ok) throw new Error(`${kind}: ${JSON.stringify(result.error)}`);
		if (!("facts" in result)) throw new Error(`${kind}: not a command`);
		return result.facts as Fact[];
	};
	const ask = (kind: string, params: object) =>
		message("query", { kind, params });
	const query = (kind: string, params: object) => {
		const result = ask(kind, params);
		if (!result.ok || !("view" in result))
			throw new Error(`${kind}: ${JSON.stringify(result)}`);
		return result.view as Record<string, unknown>;
	};
	return {
		sessionId,
		attempt,
		send,
		library,
		ask,
		query,
		position: () => position,
	};
}

export type Client = ReturnType<typeof client>;

/**
 * Plays a career one command at a time, as the renderer would: days in
 * batches of `size` series (two by default), the user's series drafted or simulated in turns, and after
 * each final stop but the last of `seasons` the next season (#1429). Each
 * call of `step` sends one command and returns its facts, or `null` at the end.
 */
export function player(
	team: string,
	seasons = 1,
	size = 2,
	from = { series: 0, season: 1 },
): Player {
	let pending: string | undefined;
	let { series, season } = from;
	/** The day of the last command if it played a batch of a day. */
	let batch: number | undefined;
	/** Whether the last command opened a season's preseason. */
	let preseason = false;
	const step = (game: Client): Fact[] | null => {
		batch = undefined;
		preseason = false;
		let facts: Fact[];
		if (drafting(game)) facts = draftTurn(game, team) as Fact[];
		else if (pending) {
			const kind = series++ % 2 ? "season.simulateSeries" : "season.playSeries";
			facts = game.send(kind, { series: pending });
			pending = undefined;
		} else {
			const { day } = game.query("season.overview", {}) as {
				day: number | null;
			};
			if (day === null && season === seasons) return null;
			if (day === null) {
				facts = game.send("career.nextSeason", {});
				season++;
				preseason = true;
			} else {
				facts = game.send("season.playDay", { day, maxSeries: size });
				batch = day;
			}
		}
		const announced = facts.find(
			({ type }) => type === "competition.seriesPending",
		);
		if (announced) pending = announced.series as string;
		return facts;
	};
	/** Whether the last command left its day with series still to play. */
	const midDay = (game: Client) =>
		batch !== undefined &&
		pending === undefined &&
		(game.query("season.overview", {}) as { day: number | null }).day === batch;
	return {
		step,
		midDay,
		/** The season the career plays, counted from 1. */
		season: () => season,
		preseason: () => preseason,
		/** Whether the season has no day left: the next step ends it. */
		seasonOver: (game: Client) =>
			pending === undefined &&
			(game.query("season.overview", {}) as { day: number | null }).day ===
				null,
		/** A player that goes on from here, for a copy of the career (#1737). */
		fork: () => {
			if (pending) throw new Error("A series is pending");
			return player(team, seasons, size, { series, season });
		},
	};
}

interface Player {
	step: (game: Client) => Fact[] | null;
	midDay: (game: Client) => boolean;
	season: () => number;
	preseason: () => boolean;
	seasonOver: (game: Client) => boolean;
	fork: () => Player;
}

/** Whether the user's series is in its draft or its games. */
export const drafting = (game: Client) => {
	const view = game.query("draft.view", {}) as { phase: string } | null;
	return view !== null && view.phase !== "over";
};

/** The career's id, from its `career.created` fact. */
export const careerId = (facts: readonly Fact[]) => {
	const created = facts.find(({ type }) => type === "career.created");
	if (typeof created?.id !== "string") throw new Error("no career.created");
	return created.id;
};

type Hosts = ReturnType<typeof careerFolder>;

/** A point of the play: commands sent, and whether a day or the user's series is half played. */
export interface Point {
	readonly commands: number;
	readonly midDay: boolean;
	readonly midSeries: boolean;
	/** The season the career plays, counted from 1. */
	readonly season: number;
	/** Whether the command opened the season's preseason (#1429). */
	readonly preseason: boolean;
}

/** Where a close happened, to check that the play hit the cases that matter. */
interface Closes {
	midDay: number;
	midSeries: number;
	all: number;
}

/** A copy of a career, taken where its first season ends, to play on (#1737). */
interface Forked {
	readonly id: string;
	readonly position: number;
	readonly facts: readonly Record<string, unknown>[];
	readonly play: Player;
	readonly commands: number;
	/** The options its player plays by, which the play from it must keep. */
	readonly seasons: number;
	readonly batch: number | undefined;
}

/** A new host with no packaged content that loads career `id` at `position`. */
function reload(hosts: Hosts, id: string, position: number) {
	const core = hosts.host({ packaged: false });
	const game = client(core);
	const loaded = game.attempt("career.load", { id });
	if (!loaded.ok || !("position" in loaded) || loaded.position !== position)
		throw new Error(`career.load: ${JSON.stringify(loaded)}`);
	return { core, game };
}

/** Copies the open career `id` of `from` into `to`'s folder, as SQLite reads it. */
function copyCareer(from: Hosts, to: Hosts, id: string) {
	const file = `${id}.sqlite`;
	const db = new DatabaseSync(join(from.folder(), file), { readOnly: true });
	try {
		db.prepare("VACUUM INTO ?").run(join(to.folder(), file));
	} finally {
		db.close();
	}
}

/**
 * Creates a career and plays it until `done` holds or its last season, of
 * `seasons` (one by default), ends. After
 * each command for which `close` holds, the core restarts: a new host with no
 * packaged content loads the career by its id and the play goes on there.
 * With `fork`, the career is copied into its folder where the first season
 * ends, without closing, and returned as `forked`; with `from`, the play goes
 * on from such a copy instead of creating a career.
 * Returns every fact, without the id that `career.created` carries.
 */
export function playCareer(
	hosts: Hosts,
	options: {
		seed: number;
		done: (game: Client, commands: number) => boolean;
		/** Whether to restart the core after this command. */
		close: (at: Point) => boolean;
		seasons?: number;
		/** A fictional league of this many teams: a shorter season. */
		league?: number;
		/** The series each command plays of a day; two by default. */
		batch?: number;
		fork?: Hosts;
		from?: Forked;
	},
) {
	const seasons = options.seasons ?? 1;
	const { from } = options;
	let core: ReturnType<typeof createCoreHost>;
	let game: Client;
	let id: string;
	const facts: Record<string, unknown>[] = [];
	let play: Player;
	let first = 1;
	if (from) {
		if (from.seasons !== seasons || from.batch !== options.batch)
			throw new Error("A copy goes on with the options it was played by");
		({ id } = from);
		({ core, game } = reload(hosts, id, from.position));
		facts.push(...from.facts);
		play = from.play;
		first = from.commands + 1;
	} else {
		core = hosts.host(options.league ? { league: options.league } : {});
		game = client(core);
		const created = game.send("career.create", {
			...forge,
			seed: options.seed,
		});
		id = careerId(created);
		facts.push(...created.map(({ id: _, ...fact }) => fact));
		play = player(forge.team, seasons, options.batch);
	}
	let forked: Forked | undefined;
	const closes: Closes = { midDay: 0, midSeries: 0, all: 0 };
	for (let commands = first; !options.done(game, commands); commands++) {
		// A broken career may never end its season: fail instead of hanging.
		if (commands > MAX_COMMANDS * seasons)
			throw new Error("The season never ended");
		const step = play.step(game);
		if (!step) break;
		facts.push(...step);
		if (
			options.fork &&
			!forked &&
			play.season() === 1 &&
			play.seasonOver(game)
		) {
			copyCareer(hosts, options.fork, id);
			forked = {
				id,
				position: game.position(),
				facts: [...facts],
				play: play.fork(),
				commands,
				seasons,
				batch: options.batch,
			};
		}
		const at = {
			commands,
			midDay: play.midDay(game),
			midSeries: drafting(game),
			season: play.season(),
			preseason: play.preseason(),
		};
		if (!options.close(at)) continue;
		if (at.midDay) closes.midDay++;
		if (at.midSeries) closes.midSeries++;
		closes.all++;
		const position = game.position();
		core.close();
		({ core, game } = reload(hosts, id, position));
	}
	return {
		id,
		facts,
		closes,
		forked,
		saved: () => saved(hosts.folder(), id),
	};
}

/** Far more commands than the fictional season takes (about 250). */
const MAX_COMMANDS = 2_000;

/** The fictional career the tests play, as «Nueva carrera» sends it. */
export const forge = {
	team: "forge",
	content: "fictional",
	seed: 5,
	name: "Forge 2026",
	ironman: false,
};

/**
 * What the career's file holds at the end, read through its own connection,
 * with the career's id taken out so two careers compare.
 */
export function saved(folder: string, id: string) {
	const db = new DatabaseSync(join(folder, `${id}.sqlite`), { readOnly: true });
	try {
		const rows = (sql: string) =>
			JSON.parse(JSON.stringify(db.prepare(sql).all()).replaceAll(id, "<id>"));
		return {
			meta: rows("SELECT game_date, content_version, sim_version FROM meta"),
			content: rows("SELECT json FROM content"),
			state: rows("SELECT * FROM state"),
			series: rows("SELECT id, record FROM series ORDER BY rowid"),
			facts: rows("SELECT position, type, fact FROM facts ORDER BY position"),
			// Added to by each save (#731): the same after any reopen.
			projections: {
				meta: rows("SELECT * FROM projections_meta"),
				honours: rows(
					"SELECT * FROM projections_honours ORDER BY year, competition",
				),
				players: rows(
					"SELECT * FROM projections_players ORDER BY year, competition, player, role, champion",
				),
				teams: rows(
					"SELECT * FROM projections_teams ORDER BY year, competition, team",
				),
				mail: rows("SELECT * FROM projections_mail ORDER BY position, id"),
				headToHead: rows(
					"SELECT * FROM projections_head_to_head ORDER BY year, team_a, team_b",
				),
			},
		};
	} finally {
		db.close();
	}
}

/**
 * Saves `facts` as one command of the market, which the career does not have
 * yet; the state stays as it is but for what `edit` changes in it.
 */
export function saveFacts(
	store: CareerStore,
	facts: readonly ({ type: string } & Record<string, unknown>)[],
	edit: (state: Record<string, unknown>) => void = () => {},
) {
	const { position, state: json, meta } = store.load();
	const state = JSON.parse(json);
	edit(state);
	store.save({
		position: position + facts.length,
		state: JSON.stringify(state),
		gameDate: meta.gameDate,
		last: {
			expectedPosition: position,
			key: "synthetic",
			facts: facts.map((fact, i) => ({ ...fact, position: position + i })),
		},
	});
}

/** Rests on the market's days before the next series (plan 17, W6). */
export function restUntilSeries(game: Client) {
	const today = () =>
		(game.query("season.overview", {}) as { day: number }).day;
	const series = (day: number) =>
		game.query("competition.schedule", {
			fromDay: day,
			toDay: day,
		}) as unknown as readonly unknown[];
	for (let day = today(); !series(day).length; day = today())
		game.send("season.playDay", { day });
}

/** Plays the first day with series to its end, so some are saved (#727). */
export function playFirstDay(game: Client) {
	restUntilSeries(game);
	const today = () =>
		(game.query("season.overview", {}) as { day: number | null }).day;
	const first = today();
	const { step } = player(forge.team);
	while (today() === first) step(game);
}

/** Plays days until the user's series is pending and simulates it. */
export function simulateFirstSeries(game: Client) {
	for (let guard = 0; guard < 200; guard++) {
		const { day } = game.query("season.overview", {}) as { day: number };
		const pending = game
			.send("season.playDay", { day, maxSeries: 2 })
			.find(({ type }) => type === "competition.seriesPending");
		if (pending)
			return game.send("season.simulateSeries", {
				series: pending.series as string,
			});
	}
	throw new Error("no series of the user");
}
