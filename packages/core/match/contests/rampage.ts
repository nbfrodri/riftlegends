import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { proFights } from "../../content/pro-fights";
import plays from "../../content/real/pro-plays.json";
import { idiv } from "../../math/int";
import { weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { KILL_BASE } from "../attribution/weights";
import type { MatchState } from "../state";
import { roll } from "./contest";

/** Pro pentakills (Leaguepedia, 277 in 13,607 games of 2021–2025, K18). */
const PRO_PENTAS = { pentas: 277, games: 13_607 } as const;
/** The pros' aces: fights where a side lost five, from 2:00 (`earlyTrades`, `pro-fights.json`). */
const PRO_ACES = [
	proFights.scores[0][4],
	proFights.scores[1][4],
	plays.earlyTrades[4] ?? [],
]
	.flat()
	.reduce<number>((sum, n) => sum + n, 0);
const PRO_GAMES = Object.values(proFights.games).reduce<number>(
	(sum, n) => sum + (n ?? 0),
	0,
);
/**
 * Chance per 10,000 that a fight where the loser loses 4 or 5 is one
 * player's rampage (K18). With five, the pros' pentakills per ace, now that
 * the fights take the pros' scores (#1471); a few more pentakills come from
 * the attribution alone (about one in 60 aces at the real players' style).
 * Four keeps its balance value.
 */
const RAMPAGE_CHANCE = {
	4: 700,
	5: idiv(PRO_PENTAS.pentas * PRO_GAMES * 10_000, PRO_PENTAS.games * PRO_ACES),
} as const;
/** Slot of the rampage draws in the attribution stream, past every kill slot. */
const RAMPAGE_SLOT = 99;
/**
 * Pro pentakills by role, per mille (Leaguepedia, 277 pentas in 13,607 games
 * of 2021–2025): the ADC is two thirds of them and the support has none.
 */
const RAMPAGE_SHARE: Readonly<Record<Role, number>> = {
	top: 79,
	jungle: 76,
	mid: 177,
	bot: 668,
	support: 5,
};

/** Who rampages, if anyone: drawn from the attribution stream by kill weight. */
export function rampage(
	state: MatchState,
	side: Side,
	won: number,
	alive: readonly Role[],
	/** The contest of the fight. */
	contest: number = CONTEST_IDS.fight,
): Role | undefined {
	if (won !== 4 && won !== 5) return undefined;
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.matchAttribution,
			game,
			state.minute,
			contest,
			0,
			RAMPAGE_SLOT,
		),
	);
	if (!roll(rng, RAMPAGE_CHANCE[won])) return undefined;
	const weights = state.context[side].attribution;
	// The pro share of rampages by role, bent by the team's own kill factors
	// (archetype and attributes): `kill / KILL_BASE` is that factor alone.
	const odds = ROLES.map((role) =>
		alive.includes(role)
			? RAMPAGE_SHARE[role] * (weights[role].kill / KILL_BASE[role])
			: 0,
	);
	return ROLES[weighted(rng, odds)];
}
