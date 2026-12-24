import { ROLES, type Side } from "@rift-legends/contracts";
import siege from "../../content/real/pro-base.json";
import { max, min, SCALE } from "../../math";
import { clamp } from "../../math/int";
import { int, shuffle } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import type { MatchCause } from "../cause-keys";
import { aliveRoles, isAlive } from "../player-state";
import { type MatchState, other } from "../state";
import { roll } from "./contest";
import { drawFor } from "./siege-chances";

/** What opens a steal in a pit contested without a fight, per 10,000. */
const OPENING = 205;
/** The least that defend a pit. */
const FEWEST = 2;

/**
 * What opens the steal of a baron taken after a won fight, per 10,000: the
 * pros' share (#1924), 6 in 240, 2.5 % ± 1.0, and the 73 that the defenders,
 * the Smites and the vision take from it on average, so that the mean chance
 * is that share: 73.6 ± 3.2 in 735 barons of 4,000 games of the real pool out
 * of the calibration blocks (seeds 12,000 to 15,999).
 */
const STOLEN = drawFor(siege.stolenBarons);
const OPENING_AFTER_FIGHT = STOLEN + 73;

/** The team that controls the pit is starting the objective. Only the rival
 * jungler comes to steal; the rest of that team is outside this contest. */
export function trySteal(
	state: MatchState,
	controllingSide: Side,
	contest: number,
	at: number,
	opening = OPENING,
) {
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(seed, SCOPES.matchSteal, game, state.minute, contest),
	);
	const side = other(controllingSide);
	// Only a jungler who is up comes to steal.
	if (!isAlive(state, side, "jungle", at)) return undefined;
	const attacker = state.context[side];
	const defender = state.context[controllingSide];
	// Only who is up defends the pit.
	const up = aliveRoles(state, controllingSide, at);
	const defenders = max(FEWEST, min(int(rng, FEWEST, ROLES.length), up.length));
	const opposingSmite = shuffle(rng, ROLES)
		.filter((role) => up.includes(role))
		.slice(0, defenders)
		.includes("jungle");
	const smite = attacker.smite - (opposingSmite ? defender.smite : 132);
	const vision =
		attacker.vision.jungle +
		attacker.vision.support -
		defender.vision.jungle -
		defender.vision.support;
	// The terms are in basis points. Defenders screen access, while the
	// defending jungler can also secure the objective with their own Smite.
	const reasons: MatchCause[] = [
		{ key: "stealOpening", points: opening },
		{ key: "stealSmite", points: smite * 2 },
		{ key: "stealVision", points: vision * 2 },
		{ key: "stealDefenders", points: -(defenders - FEWEST) * 26 },
		{ key: "stealOpposingSmite", points: opposingSmite ? -45 : 0 },
	];
	const raw = reasons.reduce((sum, { points }) => sum + points, 0);
	const chance = clamp(raw, 0, SCALE);
	if (!roll(rng, chance)) return undefined;
	return {
		side,
		chance,
		causes: reasons.filter(({ points }) => points !== 0),
		steal: {
			jungler: attacker.players.jungle,
			controllingSide,
			defenders,
			opposingSmite,
		},
	};
}

/**
 * Whether the rival of `winner` has a jungler to steal at second `at` a baron
 * taken after a won fight (#1924): one up since it ended. One who fell in it
 * comes from his base, and none of the pros' 221 barons with him just back was
 * lost.
 */
const mayBeStolen = (state: MatchState, winner: Side, at: number) =>
	isAlive(state, other(winner), "jungle", at) &&
	state[other(winner)].players.jungle.respawnAt <= state.fought;

/** The steal of the baron `winner` takes at second `at` after a won fight. */
export const stealAfterFight = (state: MatchState, winner: Side, at: number) =>
	mayBeStolen(state, winner, at)
		? trySteal(state, winner, CONTEST_IDS.conversion, at, OPENING_AFTER_FIGHT)
		: undefined;

/**
 * Chance, per 10,000, that `winner` goes at second `at` for the baron he takes
 * with a chance of `share`: the pros' shares count the winner's barons, not
 * the ones stolen from him.
 */
export const triesFor = (
	share: number,
	state: MatchState,
	winner: Side,
	at: number,
) =>
	mayBeStolen(state, winner, at)
		? drawFor([share, SCALE], SCALE - STOLEN)
		: share;
