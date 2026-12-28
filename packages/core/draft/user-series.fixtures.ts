import {
	CONTRACT_VERSION,
	type DraftAdvice,
	type DraftView,
	type MatchContent,
} from "@rift-legends/contracts";
import { fictionalContent } from "../ai/fixtures/content";
import { fictionalMatchContent } from "../match/fixtures/content";
import { type Fact, openSession, type Session } from "../server/dispatcher";
import type { DraftCommand, DraftQuery } from "../test/envelopes";
import { draftDispatcher, draftStateWith } from "./index";
import type { SeriesState } from "./series";

// A quick-draft series of the user's team, `forge`, against the coach of `shoal`.

export const USER = "forge";
export const POOL = fictionalContent.champions.map(({ id }) => id);

export interface SeriesOptions {
	readonly seed?: number;
	readonly format?: "bo1" | "bo3" | "bo5";
	readonly fearless?: "hard" | "soft" | "off";
	readonly pool?: readonly string[];
	readonly match?: MatchContent;
	/** Who drafts each team; the user against a coach when absent. */
	readonly ai?: readonly ["coach" | null, "coach" | null] | "absent";
	/** `delegated` gives the user's team to its coach from the start. */
	readonly delegated?: boolean;
}

export function userSeries(options: SeriesOptions = {}) {
	let session: Session<SeriesState> = openSession(
		1,
		draftStateWith(fictionalContent, options.match ?? fictionalMatchContent),
	);
	const facts: Fact[] = [];
	const attempt = (
		kind: string,
		payload: object,
		expectedPosition = session.position,
	) => {
		const handled = draftDispatcher.handle(session, {
			v: CONTRACT_VERSION,
			kind,
			sessionId: 1,
			expectedPosition,
			payload,
		} as DraftCommand);
		session = handled.session;
		return handled.response;
	};
	const send = (kind: string, payload: object = {}) => {
		const response = attempt(kind, payload);
		if (!response.ok)
			throw new Error(`${kind}: ${JSON.stringify(response.error)}`);
		facts.push(...response.facts);
		return response.facts;
	};
	const query = (kind: string) =>
		draftDispatcher.query(session, {
			v: CONTRACT_VERSION,
			kind,
			sessionId: 1,
			params: {},
		} as DraftQuery);
	const answered = <V>(kind: string) => {
		const result = query(kind);
		if (!result.ok) throw new Error(JSON.stringify(result.error));
		return result.view as V;
	};
	send("series.start", {
		teams: [USER, "shoal"],
		format: options.format ?? "bo1",
		fearless: options.fearless ?? "hard",
		timer: false,
		pool: options.pool ?? POOL,
		seed: options.seed ?? 7,
		...(options.ai === "absent"
			? {}
			: { ai: options.ai ?? [options.delegated ? "coach" : null, "coach"] }),
	});
	return {
		attempt,
		send,
		query,
		facts: facts as readonly Fact[],
		position: () => session.position,
		state: () => session.state,
		view: () => answered<DraftView>("draft.view"),
		advice: () => answered<DraftAdvice>("draft.advice"),
	};
}

export type UserSeries = ReturnType<typeof userSeries>;

type UserTurn = (series: UserSeries, view: DraftView) => void;

/** Drafts one game, up to its match; `onUserTurn` acts in each turn of the user. */
export function draftGame(series: UserSeries, onUserTurn: UserTurn) {
	for (let guard = 0; guard < 30; guard++) {
		const view = series.view();
		if (!view.turn) return series.facts;
		if (view.turn.team === USER) onUserTurn(series, view);
		else series.send("draft.ai");
	}
	throw new Error("the draft never ended");
}

/** Plays the whole series, drafting each game as `draftGame` does. */
export function playOut(series: UserSeries, onUserTurn: UserTurn) {
	while (series.view().phase !== "over") {
		draftGame(series, onUserTurn);
		series.send("match.play");
	}
	return series.facts;
}

export const coachActs = (series: UserSeries) =>
	void series.send("draft.ai", { coach: true });

/** Lets the coaches draft until `stop` says so of the turn. */
export function draftUntil(
	series: UserSeries,
	stop: (turn: NonNullable<DraftView["turn"]>) => boolean,
) {
	for (let guard = 0; guard < 30; guard++) {
		const { turn } = series.view();
		if (!turn) break;
		if (stop(turn)) return turn;
		series.send("draft.ai", turn.team === USER ? { coach: true } : {});
	}
	throw new Error("that turn never came");
}
