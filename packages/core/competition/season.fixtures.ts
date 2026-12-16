import {
	competitionCommands,
	competitionQueries,
	parseCommand,
	parseQuery,
	ROLES,
} from "@rift-legends/contracts";
import { expect } from "vitest";
import {
	loadRealExhibitionContent,
	packagedDraftContent,
	packagedMatchContent,
} from "../content";
import { openSession } from "../server/dispatcher";
import { CONTENT_VERSION } from "../version";
import {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "./handlers";

export const teams = ["forge", "shoal", "breakwater", "sunspoke"].map(
	(id, index) => ({
		id,
		competition: "league",
		region: "region",
		rank: index + 1,
	}),
);
export const window = {
	startWeek: 0,
	weeks: 2,
	matchDays: 7,
	maxSeriesPerDay: 4,
};
export const season = {
	year: 2026,
	seed: 42,
	teams,
	competitions: [
		{
			id: "league",
			kind: "league",
			verified: false,
			tiebreakerBestOf: 3,
			fearless: "hard",
			tiebreak: ["seriesWins", "gameDiff", "headToHead"],
			stages: [
				{
					id: "split",
					window,
					entrants: { kind: "fixed", teams: teams.map(({ id }) => id) },
					play: {
						type: "swiss",
						size: 4,
						wins: 1,
						losses: 1,
						bestOf: 1,
						decisiveBestOf: 1,
						round1: "pots",
						avoid: [],
					},
				},
			],
		},
	],
};

/**
 * A season session driven as the host drives it (#656): each message goes
 * through JSON and the competition catalogs, then to `seasonDispatcher`. It
 * starts with the packaged content and can name the real one.
 */
export function client() {
	let session = openSession<SeasonSession>(
		1,
		seasonStateWith(function* () {
			yield {
				content: packagedDraftContent,
				match: packagedMatchContent,
				version: CONTENT_VERSION,
			};
			yield loadRealExhibitionContent();
		}),
	);
	const envelope = (kind: string, fields: object): unknown =>
		JSON.parse(
			JSON.stringify({ v: 1, sessionId: session.id, kind, ...fields }),
		);
	return {
		send(kind: string, payload: object, expectedPosition = session.position) {
			const parsed = parseCommand(
				competitionCommands,
				envelope(kind, { payload, expectedPosition }),
			);
			if (!parsed.ok) return parsed;
			const handled = seasonDispatcher.handle(session, parsed.command);
			session = handled.session;
			return handled.response;
		},
		query(kind: string, params: object) {
			const parsed = parseQuery(competitionQueries, envelope(kind, { params }));
			if (!parsed.ok) return parsed;
			return seasonDispatcher.query(session, parsed.query);
		},
		position: () => session.position,
		/** The session's state, for tests that read or edit what it keeps. */
		state: () => session.state,
	};
}

export function accepted<R extends { ok: boolean }>(result: R) {
	expect(
		result,
		JSON.stringify("error" in result ? result.error : null),
	).toMatchObject({ ok: true });
	if (!("facts" in result)) throw new Error("Expected facts");
	return result as Extract<R, { facts: unknown }>;
}

/** What the season helpers need: the core client here, the host's in core-host. */
interface Driver {
	send(kind: string, payload: object): { ok: boolean };
	query(kind: string, params: object): { ok: boolean };
}

export type Fact = Record<string, unknown> & { type: string };

export const factsOf = (core: Driver, kind: string, payload: object): Fact[] =>
	(accepted(core.send(kind, payload)) as { facts: Fact[] }).facts;
export const schedule = (core: Driver) => {
	const result = core.query("competition.schedule", { team: "forge" });
	if (!("view" in result)) throw new Error("no schedule");
	return result.view as { id: string; day: number; status: string }[];
};
export const draftView = (core: Driver) => {
	const result = core.query("draft.view", {});
	if (!("view" in result)) throw new Error("no draft view");
	return result.view as {
		turn: { team: string; action: string; options?: string[] } | null;
		phase: string;
		blue: { team: string; picks: string[] };
		red: { team: string; picks: string[] };
		availability: { champion: string; status: string }[];
	};
};

/** The user's team picks the first free champion and takes the first side. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function playHuman(core: Driver, series: string): Fact[] {
	const facts = factsOf(core, "season.playSeries", { series });
	for (let guard = 0; guard < 400; guard++) {
		if (facts.some(({ type }) => type === "competition.seriesRecorded"))
			return facts;
		const view = draftView(core);
		const turn = view.turn;
		if (view.phase === "result") {
			facts.push(...factsOf(core, "match.play", {}));
		} else if (turn?.team !== "forge") {
			facts.push(...factsOf(core, "draft.ai", {}));
		} else if (turn.action === "side") {
			facts.push(
				...factsOf(core, "side.choose", {
					team: "forge",
					choice: turn.options?.[0],
				}),
			);
		} else if (turn.action === "ban") {
			facts.push(
				...factsOf(core, "draft.ban", { team: "forge", champion: null }),
			);
		} else if (turn.action === "pick") {
			const free = view.availability.find(({ status }) => status === "free");
			facts.push(
				...factsOf(core, "draft.pick", {
					team: "forge",
					champion: free?.champion,
				}),
			);
		} else {
			const mine = view.blue.team === "forge" ? view.blue : view.red;
			const roles = Object.fromEntries(
				ROLES.map((role, index) => [role, mine.picks[index]]),
			);
			facts.push(...factsOf(core, "draft.roles", { team: "forge", roles }));
		}
	}
	throw new Error("the series never ended");
}
