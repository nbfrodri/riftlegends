import type { Personality } from "@rift-legends/contracts";
import type { AiPace } from "../../settings/ai-pace";
import { pacing } from "./pacing";

/** What the timing of an AI ban or pick reads, all of it from its `ai.decided` fact. */
export interface AiTempoInput {
	decision: {
		game: number;
		step: number;
		team: string;
		/** `null` is an empty ban. */
		champion: string | null;
		/** Its next best options, with their chance per 10,000. */
		alternatives: readonly { champion: string; chance: number }[];
	};
	personality: Personality;
	pace: AiPace;
	reduced: boolean;
	/** The turn length in Settings: the AI never waits longer. */
	turnMs: number;
}

/** How an AI turn is shown: champions hovered at each time, then the lock. */
export interface AiTempo {
	beats: readonly { atMs: number; hover: string }[];
	/** The other top options the AI hovers first, in order, on a close decision. */
	feints: readonly string[];
	lockMs: number;
}

const MIN_MS = 1_000;
const MAX_MS = 6_000;
/** A runner-up with this chance (per 10,000) or more makes the decision close. */
const CLOSE_CHANCE = 2_000;

/**
 * How each coach personality drafts at the table: a decisive coach is quicker
 * and rarely feints; one who plays mind games takes longer and feints more.
 * `speed` scales the pause in percent; `feint` is the chance in percent of
 * each change of mind, up to `changes` close options before its choice.
 */
const STYLE = {
	decisive: { speed: 75, feint: 20, changes: 1 },
	steady: { speed: 100, feint: 50, changes: 2 },
	tricky: { speed: 125, feint: 85, changes: 3 },
} as const;
const STYLE_OF: Record<Personality, keyof typeof STYLE> = {
	meta: "decisive",
	early: "decisive",
	architect: "decisive",
	balanced: "steady",
	comfort: "steady",
	scaling: "steady",
	"side-lane": "steady",
	counterpick: "tricky",
	pocket: "tricky",
	flex: "tricky",
	"star-ban": "tricky",
	"pool-drain": "tricky",
};

/** FNV-1a 32-bit of `text`: the same decision always looks the same. */
function hash(text: string) {
	let value = 2166136261;
	for (let i = 0; i < text.length; i++) {
		value ^= text.charCodeAt(i);
		value = Math.imul(value, 16777619) >>> 0;
	}
	return value;
}

type Option = AiTempoInput["decision"]["alternatives"][number];

/**
 * The timing of an AI ban or pick (#1010), only presentation: the core has
 * already decided. Realistic: longer when its best options are close and in
 * the last bans and picks; on a close decision it may hover another top option
 * first (never with reduced motion). Fast: today's fixed pause, no hover.
 */
export function aiTempo(input: AiTempoInput): AiTempo {
	if (input.pace === "fast")
		return { beats: [], feints: [], lockMs: pacing.aiPauseMs };
	const { decision } = input;
	const style = STYLE[STYLE_OF[input.personality]];
	const runnerUp = decision.alternatives.reduce<Option | null>(
		(best, option) => (!best || option.chance > best.chance ? option : best),
		null,
	);
	// 0 (obvious) to 10,000 (a runner-up at 50 % or more).
	const closeness = Math.min(10_000, (runnerUp?.chance ?? 0) * 2);
	const seed = hash(
		`${decision.game}:${decision.step}:${decision.team}:${decision.champion ?? ""}`,
	);
	// The second ban phase and the last picks weigh more (20 steps).
	const stage = decision.step >= 16 ? 1_200 : decision.step >= 12 ? 600 : 0;
	const raw = MIN_MS + Math.floor((closeness * 3) / 10) + stage + (seed % 801);
	const lockMs = Math.min(
		input.turnMs,
		Math.max(MIN_MS, Math.min(MAX_MS, Math.floor((raw * style.speed) / 100))),
	);
	if (!decision.champion) return { beats: [], feints: [], lockMs };
	const at = (percent: number) => Math.floor((lockMs * percent) / 100);
	// Each close option, best first, is one more change of mind while the dice allow.
	const close = input.reduced
		? []
		: decision.alternatives
				.filter((option) => option.chance >= CLOSE_CHANCE)
				.sort((a, b) => b.chance - a.chance)
				.slice(0, style.changes);
	const feints: string[] = [];
	for (const [i, option] of close.entries()) {
		if (hash(`${seed}:${i}`) % 100 >= style.feint) break;
		feints.push(option.champion);
	}
	if (feints.length === 0)
		return {
			beats: [{ atMs: at(55), hover: decision.champion }],
			feints,
			lockMs,
		};
	// The changes spread from a quarter to two thirds of the wait; the choice shows last.
	return {
		beats: [
			...feints.map((hover, i) => ({
				atMs: at(25 + Math.floor((40 * i) / feints.length)),
				hover,
			})),
			{ atMs: at(70), hover: decision.champion },
		],
		feints,
		lockMs,
	};
}
