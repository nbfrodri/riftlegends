import {
	type AiContent,
	CONTRACT_VERSION,
	type DraftView,
} from "@rift-legends/contracts";
import { fictionalContent } from "../ai/fixtures/content";
import { draftDispatcher, draftStateWith } from "../draft/index";
import type { SeriesState } from "../draft/series";
import { fictionalMatchContent } from "../match/fixtures/content";
import { pick } from "../rng/helpers";
import { createRng } from "../rng/streams";
import { type Fact, openSession, type Session } from "../server/dispatcher";
import type { DraftCommand } from "./envelopes";
import { syntheticContent } from "./synthetic-content";

export interface PlayOptions {
	readonly seed: number;
	readonly format: "bo1" | "bo3" | "bo5";
	readonly fearless: "hard" | "soft" | "off";
	readonly pool: readonly string[];
	/** The series' order of teams; the competition can list either first. */
	readonly teams?: readonly [string, string];
	/** Called before each legal command, with the facts so far; it may try anything on the session. */
	readonly probe?: (
		session: Session<SeriesState>,
		view: DraftView,
		facts: readonly Fact[],
	) => void;
}

/**
 * Plays a whole series through the dispatcher with legal random choices
 * drawn from `seed`. Used by the property tests and the draft golden.
 */
export const playSeries = (options: PlayOptions): Fact[] =>
	playSeriesSession(options).facts;

/** `playSeries`, with the finished session for the queries that read it. */
export const playSeriesSession = (
	options: PlayOptions,
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
): { facts: Fact[]; session: Session<SeriesState> } => {
	const rng = createRng(options.seed);
	const facts: Fact[] = [];
	const teams = options.teams ?? (["blue-team", "red-team"] as const);
	const content = syntheticContent(options.pool, teams);
	let session = openSession<SeriesState>(
		1,
		draftStateWith(content.draft, content.match),
	);
	const send = (kind: string, payload: object) => {
		const result = draftDispatcher.handle(session, {
			v: CONTRACT_VERSION,
			kind,
			sessionId: 1,
			expectedPosition: session.position,
			payload,
		} as DraftCommand);
		if (!result.response.ok) {
			throw new Error(
				`${kind} rejected: ${JSON.stringify(result.response.error)}`,
			);
		}
		session = result.session;
		facts.push(...result.response.facts);
	};
	const view = () =>
		draftDispatcher.query(session, {
			v: CONTRACT_VERSION,
			kind: "draft.view",
			sessionId: 1,
			params: {},
		});

	send("series.start", {
		teams,
		format: options.format,
		fearless: options.fearless,
		timer: true,
		pool: options.pool,
		seed: options.seed,
	});
	for (;;) {
		const answer = view();
		if (!answer.ok) throw new Error("draft.view failed");
		const current = answer.view as DraftView;
		if (current.phase === "over") return { facts, session };
		options.probe?.(session, current, facts);
		const turn = current.turn;
		if (current.phase === "result" || !turn) {
			send("match.play", {});
		} else if (turn.action === "side") {
			send("side.choose", { team: turn.team, choice: pick(rng, turn.options) });
		} else if (turn.action === "roles") {
			const [top, jungle, mid, bot, support] = current[turn.side].picks;
			send("draft.roles", {
				team: turn.team,
				roles: { top, jungle, mid, bot, support },
			});
		} else {
			const free = current.availability
				.filter((entry) => entry.status === "free")
				.map((entry) => entry.champion);
			const roll = pick(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
			if (roll === 0) send("draft.timeout", {});
			else if (turn.action === "ban" && roll === 1) {
				send("draft.ban", { team: turn.team, champion: null });
			} else {
				send(`draft.${turn.action}`, {
					team: turn.team,
					champion: pick(rng, free),
				});
			}
		}
	}
};

/** The plan 07 golden keeps the original 40-pick pool as a simulation input. */
export const playAiSeries = (
	seed: number,
	content: AiContent = fictionalContent,
): Fact[] => {
	let session = openSession<SeriesState>(
		1,
		draftStateWith(content, fictionalMatchContent),
	);
	const facts: Fact[] = [];
	const send = (kind: string, payload: object) => {
		const result = draftDispatcher.handle(session, {
			v: CONTRACT_VERSION,
			kind,
			sessionId: 1,
			expectedPosition: session.position,
			payload,
		} as DraftCommand);
		if (!result.response.ok) throw new Error(`${kind} rejected`);
		session = result.session;
		facts.push(...result.response.facts);
	};
	send("series.start", {
		teams: ["forge", "shoal"],
		format: "bo3",
		fearless: "hard",
		timer: false,
		pool: fictionalContent.champions.slice(0, 40).map((c) => c.id),
		seed,
		ai: [
			{ personality: "architect", coachRating: 42 },
			{ personality: "counterpick", coachRating: 30 },
		],
	});
	while (session.state.phase !== "over") {
		send(session.state.phase === "result" ? "match.play" : "draft.ai", {});
	}
	return facts;
};
