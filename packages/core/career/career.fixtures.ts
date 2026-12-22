import {
	type ContentSet,
	careerCommands,
	checkSavedCareer,
	parseCommand,
	ROLES,
	STAFF_ATTRIBUTES,
	type StaffMember,
	staffMember,
} from "@rift-legends/contracts";
import type { SeasonContent, SeasonSession } from "../competition/handlers";
import {
	loadRealCareerContent,
	packagedDraftContent,
	packagedMatchContent,
} from "../content";
import { openSession, type Session } from "../server/dispatcher";
import { CONTENT_VERSION } from "../version";
import { type CareerSetup, type CareerState, careerStateWith } from "./career";
import { careerDispatcher } from "./handlers";
import { type Move, movements } from "./history";
import { withRosterMoves } from "./rosters";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";

// A career session against the core, with the packaged content sets.

export type Fact = Record<string, unknown> & { type: string };

const packaged: Record<ContentSet, () => SeasonContent> = {
	fictional: () => ({
		content: packagedDraftContent,
		match: packagedMatchContent,
		version: CONTENT_VERSION,
	}),
	real: loadRealCareerContent,
};

/** The team of a fictional player, whose id starts with it. */
const teamOf = (player: string) => player.slice(0, player.indexOf("-"));

/**
 * The fictional match content with only its first `teams` teams and their
 * players: a shorter league, for tests that play whole seasons (#1429).
 */
export function shortLeague(teams: number, match = packagedMatchContent) {
	const kept = new Set(match.teams.slice(0, teams).map(({ id }) => id));
	return {
		...match,
		teams: match.teams.filter(({ id }) => kept.has(id)),
		players: match.players.filter(({ id }) => kept.has(teamOf(id))),
	};
}

export const GAME_VERSION = "0.1.0-test";
export const CAREER_ID = "career-1";
export const SCHEMA_VERSION = 1;

/** A career session; `sets` replaces packaged content sets. */
export function careerCore(
	sets: Partial<Record<ContentSet, () => SeasonContent>> = {},
) {
	/** How many times each content set was loaded. */
	const loads: Record<ContentSet, number> = { fictional: 0, real: 0 };
	let session: Session<CareerState> = openSession(
		1,
		careerStateWith({
			id: CAREER_ID,
			gameVersion: GAME_VERSION,
			schemaVersion: SCHEMA_VERSION,
			content: {
				fictional: () => {
					loads.fictional++;
					return (sets.fictional ?? packaged.fictional)();
				},
				real: () => {
					loads.real++;
					return (sets.real ?? packaged.real)();
				},
			},
		}),
	);
	/** The core's answer, accepted or not. */
	const attempt = (kind: string, payload: object) => {
		const parsed = parseCommand(careerCommands, {
			v: 1,
			sessionId: 1,
			kind,
			expectedPosition: session.position,
			payload,
		});
		if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
		const handled = careerDispatcher.handle(session, parsed.command);
		session = handled.session;
		return handled.response;
	};
	const send = (kind: string, payload: object): Fact[] => {
		const response = attempt(kind, payload);
		if (!response.ok)
			throw new Error(`${kind}: ${JSON.stringify(response.error)}`);
		return response.facts as Fact[];
	};
	const query = (kind: string, params: object) => {
		const result = careerDispatcher.query(session, {
			v: 1,
			sessionId: 1,
			kind,
			params,
		} as Parameters<typeof careerDispatcher.query>[1]);
		if (!result.ok) throw new Error(`${kind}: ${JSON.stringify(result.error)}`);
		return result.view as Record<string, unknown>;
	};
	return {
		attempt,
		send,
		query,
		loads,
		session: () => session,
		/** A synthetic market block until the career has market commands. */
		move: (...facts: Fact[]): readonly Move[] => {
			const { career } = session.state;
			const year = career?.season.season?.year;
			if (!career || !year) throw new Error("no season");
			const moves = facts.flatMap((fact, i) =>
				movements({ ...fact, position: session.position + i }, year, 0),
			);
			session = {
				...session,
				position: session.position + facts.length,
				state: { ...session.state, career: withRosterMoves(career, moves) },
			};
			return moves;
		},
		/** Replaces the session, as a core that reads the career back would. */
		restore: (next: Session<CareerState>) => {
			session = next;
		},
		/** The season the career plays. */
		season: (): SeasonSession | undefined => session.state.career?.season,
	};
}

export const staffPerson = (
	id: string,
	team: string,
	knownRole: StaffMember["knownRole"],
) =>
	staffMember.parse({
		id,
		team,
		name: id,
		knownRole,
		attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 50])),
		languages: ["en"],
	});

/** Forge has a full head of staff; Shoal has no head coach. */
const STAFF = [
	staffPerson("ana", "forge", { role: "headCoach" }),
	staffPerson("bo", "forge", { role: "assistantCoach" }),
	staffPerson("cy", "forge", { role: "analyst" }),
	staffPerson("dee", "shoal", { role: "assistantCoach" }),
	staffPerson("eli", "shoal", { role: "analyst" }),
];

/** Forge's career, in a league of four whose content has `staff`. */
export function staffedCareer(staff: readonly StaffMember[] = STAFF) {
	const game = careerCore({
		fictional: () => ({
			content: packagedDraftContent,
			match: { ...shortLeague(4), staff: [...staff] },
			version: CONTENT_VERSION,
		}),
	});
	const start = { team: "forge", content: "fictional", seed: 5 };
	return { game, created: game.send("career.create", start) };
}

/** What both a career and an exhibition season answer, to drive them alike. */
export interface Game {
	send(kind: string, payload: object): Fact[];
	query(kind: string, params: object): Record<string, unknown>;
	season(): SeasonSession | undefined;
}

/** What `draftTurn` needs: a game it drafts through its commands and views. */
type Drafter = Pick<Game, "send" | "query">;

/** One command of the user's draft, as the screens would send it. */
export function draftTurn(game: Drafter, team: string) {
	const view = game.query("draft.view", {}) as unknown as {
		turn: { team: string; action: string; options?: string[] } | null;
		phase: string;
		blue: { team: string; picks: string[] };
		red: { team: string; picks: string[] };
		availability: { champion: string; status: string }[];
	};
	const { turn } = view;
	if (view.phase === "result") return game.send("match.play", {});
	if (turn?.team !== team) return game.send("draft.ai", {});
	if (turn.action === "side")
		return game.send("side.choose", { team, choice: turn.options?.[0] });
	if (turn.action === "ban")
		return game.send("draft.ban", { team, champion: null });
	if (turn.action === "pick") {
		const free = view.availability.find(({ status }) => status === "free");
		return game.send("draft.pick", { team, champion: free?.champion });
	}
	const mine = view.blue.team === team ? view.blue : view.red;
	const roles = Object.fromEntries(
		ROLES.map((role, index) => [role, mine.picks[index]]),
	);
	return game.send("draft.roles", { team, roles });
}

/**
 * Plays the season to its end with `team` as the user's: days in batches of
 * two by default, and the user's series drafted and simulated in turns. Returns
 * every fact in order. `stop` ends it earlier, with no series pending.
 */
export function playToTheEnd(
	game: Game,
	team: string,
	batchSize = () => 2,
	stop: (facts: readonly Fact[]) => boolean = () => false,
): Fact[] {
	const facts: Fact[] = [];
	let series = 0;
	for (;;) {
		const season = game.season();
		const human = season?.human;
		if (human && human.state.phase !== "over")
			facts.push(...draftTurn(game, team));
		else if (season?.season?.pending) {
			const kind = series++ % 2 ? "season.simulateSeries" : "season.playSeries";
			facts.push(...game.send(kind, { series: season.season.pending }));
		} else {
			const { day } = game.query("season.overview", {}) as {
				day: number | null;
			};
			if (day === null || stop(facts)) return facts;
			facts.push(
				...game.send("season.playDay", { day, maxSeries: batchSize() }),
			);
		}
	}
}

/**
 * What lets the board sack in the second season, at the first of two splits: a
 * closed season that is not the first, and playoffs that are their own split.
 */
export const sackable = <
	Format extends { readonly stages: readonly { readonly id: string }[] },
>(
	formats: readonly Format[],
) => ({
	history: [{ season: 2025, objectives: [] }],
	formats: formats.map((format) => ({
		...format,
		stages: format.stages.map((stage) => ({
			...stage,
			name: {
				split: stage.id === "regular" ? "spring" : "summer",
				stage: stage.id,
			},
		})),
	})),
});

/** Loaders that fail: a career read back must never load a packaged set. */
export const noPackagedContent: CareerSetup = {
	id: "unused",
	gameVersion: "0.2.0",
	schemaVersion: 1,
	content: {
		fictional: () => {
			throw new Error("packaged content loaded");
		},
		real: () => {
			throw new Error("packaged content loaded");
		},
	},
};

/**
 * Reads back a saved career, which the host's check must accept (#966), with
 * the `facts` its AI boards are rebuilt from and the `moves` of its people.
 */
export const reread = (
	state: CareerState,
	facts: readonly Fact[] = [],
	moves: readonly Move[] = [],
) => {
	const content = careerContent(state);
	const checked = checkSavedCareer(
		parseCareer({ content, ...saveCareer(state) }),
	);
	if (!checked)
		throw new Error("The saved career is not one this build writes");
	return readCareer(noPackagedContent, checked, facts, moves);
};

/** Every attribute of `player` at `value`. */
const flat = <P extends { attributes: Record<string, number> }>(
	player: P,
	value: number,
): P => ({
	...player,
	attributes: Object.fromEntries(
		Object.keys(player.attributes).map((key) => [key, value]),
	) as P["attributes"],
});

/**
 * A league of four teams, Forge's players at `forge` and the rest at `rivals`
 * (as they are, if absent): Forge at 0 misses every objective, and at 100
 * against 0 meets them all. The content, not a seed, sets the verdicts.
 */
export const forgeAt =
	(forge?: number, rivals?: number) => (): SeasonContent => {
		const match = shortLeague(4);
		const forgeOf = (id: string) => id.startsWith("forge-");
		return {
			content: packagedDraftContent,
			match: {
				...match,
				players: match.players.map((player) =>
					forgeOf(player.id)
						? forge === undefined
							? player
							: flat(player, forge)
						: rivals === undefined
							? player
							: flat(player, rivals),
				),
			},
			version: CONTENT_VERSION,
		};
	};
