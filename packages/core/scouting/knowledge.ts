import {
	PLAYER_PERSONALITY_IDS,
	type PlayerAttribute,
	type PlayerPersonality,
} from "@rift-legends/contracts";
import type { OfferClub } from "../career/offers";
import { SCALE } from "../math/fixed";
import { clamp, max, roundHalfEven } from "../math/int";
import { agePeak } from "../players/age";
import { int, pick, shuffle } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";

const ANNUAL_LOSS = 10;
const MAX_ATTRIBUTE_WIDTH = 20;
const MAX_PEAK_SHIFT = 2;
const MEDIUM = 40;
const HIGH = 80;

/** Domestic division at first sight. Undiscovered SoloQ players have no card. */
export function initialKnowledge(division: OfferClub["division"] | "soloQ") {
	return { 1: 60, 2: 30, soloQ: 0 }[division];
}

/** Apply to one player on a roster change or once after annual development. */
export function playerKnowledge(
	known: number,
	own: boolean,
	event: "roster" | "development" = "roster",
) {
	if (own) return 100;
	return clamp(known - (event === "development" ? ANNUAL_LOSS : 0), 0, 100);
}

interface Report {
	readonly careerSeed: number;
	readonly userTeam: string;
	readonly player: string;
	readonly year: number;
	readonly knowledge: number;
}

function annualDraw(
	{ careerSeed, userTeam, player, year }: Report,
	field: PlayerAttribute | "peak" | "personality",
) {
	const teamId = idWords(userTeam);
	const playerId = idWords(player);
	return createRng(
		deriveSeed(
			careerSeed,
			SCOPES.scouting,
			teamId.length,
			...teamId,
			playerId.length,
			...playerId,
			...idWords(field),
			year,
		),
	);
}

/** Keep at least two possible values until the exactness threshold (U1, S7). */
function rangeWidth(knowledge: number, exactAt: number, widest: number) {
	if (knowledge >= exactAt) return 0;
	return max(1, roundHalfEven(widest * (exactAt - knowledge), exactAt));
}

/**
 * Keep the same relative position as knowledge grows. At the edges move
 * the whole interval inwards so even a rating of 0 or 100 stays uncertain.
 */
function estimateRange(
	report: Report,
	field: PlayerAttribute | "peak",
	value: number,
	width: number,
	floor: number,
	ceiling: number,
) {
	const position = int(annualDraw(report, field), 0, SCALE);
	const offset = roundHalfEven(position * width, SCALE);
	const min = clamp(value - offset, floor, ceiling - width);
	return { min, max: min + width };
}

export function attributeRange(
	report: Report,
	attribute: PlayerAttribute,
	value: number,
) {
	const width = rangeWidth(report.knowledge, 100, MAX_ATTRIBUTE_WIDTH);
	return estimateRange(report, attribute, value, width, 0, 100);
}

/** baseAge is the role-adjusted curve's peak before the player's own shift. */
export function peakRange(report: Report, baseAge: number) {
	const peak = baseAge + agePeak(report.careerSeed, report.player);
	const width = rangeWidth(report.knowledge, HIGH, 2 * MAX_PEAK_SHIFT);
	return estimateRange(
		report,
		"peak",
		peak,
		width,
		baseAge - MAX_PEAK_SHIFT,
		baseAge + MAX_PEAK_SHIFT,
	);
}

export function personalityEstimate(report: Report, actual: PlayerPersonality) {
	if (report.knowledge >= HIGH) {
		return {
			confidence: "high",
			likely: actual,
			candidates: [actual],
		} as const;
	}
	const confidence = report.knowledge >= MEDIUM ? "medium" : "low";
	const rng = annualDraw(report, "personality");
	const alternatives = shuffle(
		rng,
		PLAYER_PERSONALITY_IDS.filter((id) => id !== actual),
	).slice(0, confidence === "low" ? 2 : 1);
	// Catalog order gives no hint about which candidate is the real one.
	const candidates = PLAYER_PERSONALITY_IDS.filter(
		(id) => id === actual || alternatives.includes(id),
	);
	// Double weight for the truth: 1/2 at low confidence, 2/3 at medium.
	const likely = pick(rng, [actual, ...candidates]);
	return { confidence, likely, candidates } as const;
}
