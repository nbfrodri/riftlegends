import {
	competitionCommands,
	draftCommands,
	parseCommand,
} from "@rift-legends/contracts";
import { packagedDraftContent, packagedMatchContent } from "../content";
import { openSession } from "../server/dispatcher";
import type { SeasonCommand, SeasonQuery } from "../test/envelopes";
import { CONTENT_VERSION } from "../version";
import {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "./handlers";

// A fictional league of four with the user's team, `forge`, against the core.

export type Fact = Record<string, unknown> & { type: string };

const teams = ["forge", "shoal", "breakwater", "sunspoke"].map((id, rank) => ({
	id,
	competition: "league",
	region: "region",
	rank: rank + 1,
}));
export const season = {
	year: 2026,
	seed: 42,
	humanTeam: "forge",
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
					window: { startWeek: 0, weeks: 2, matchDays: 7, maxSeriesPerDay: 4 },
					entrants: { kind: "fixed", teams: teams.map(({ id }) => id) },
					play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 3 },
				},
			],
		},
	],
};

export function core(match = packagedMatchContent) {
	let session = openSession<SeasonSession>(
		1,
		seasonStateWith(function* () {
			yield {
				content: packagedDraftContent,
				match,
				version: CONTENT_VERSION,
			};
		}),
	);
	/** The core's answer, accepted or not. */
	const attempt = (kind: string, payload: object) => {
		const envelope = {
			v: 1,
			sessionId: 1,
			kind,
			expectedPosition: session.position,
			payload,
		};
		const parsed = kind.startsWith("season.")
			? parseCommand(competitionCommands, envelope)
			: parseCommand(draftCommands, envelope);
		if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
		const handled = seasonDispatcher.handle(
			session,
			parsed.command as SeasonCommand,
		);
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
		const result = seasonDispatcher.query(session, {
			v: 1,
			sessionId: 1,
			kind,
			params,
		} as SeasonQuery);
		if (!result.ok) throw new Error(`${kind}: ${JSON.stringify(result.error)}`);
		return result.view as Record<string, unknown>;
	};
	/** The session's state, for tests that read or edit what it keeps. */
	const state = () => session.state;
	/** Puts another state in the session, as opening an edited save would. */
	const edit = (change: (state: SeasonSession) => SeasonSession) => {
		session = { ...session, state: change(session.state) };
	};
	return { attempt, send, query, state, edit };
}

export type Core = ReturnType<typeof core>;
