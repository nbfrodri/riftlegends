import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { idiv } from "../../math/int";
import { CONTEST_IDS } from "../../rng/scopes";
import { attribute } from "../attribution/attribute";
import { withMarks } from "../attribution/champion-weights";
import { huntVictim } from "../attribution/victim";
import type { MatchCause } from "../cause-keys";
import { plannedChance } from "../initiative";
import { pitTimers } from "../pits";
import { aliveRoles, gameSecond } from "../player-state";
import type { Calendar } from "../schedule";
import { type MatchState, other } from "../state";
import { caught, chaseOf, standing } from "./chase";
import { type Contest, roll } from "./contest";
import { edge, outcome } from "./edge";
import { kill } from "./lane";

// Hunts of plan 45, E2 (#1396): from 14:00, a side catches one player of the
// other out of a fight. One death, in the victim's zone, or more in a chase
// (#1983). It opens no window to take an objective (user, 11-12): only a won
// fight does.

/** The first minute with hunts: 14:00 to 15:00. */
const FIRST_MINUTE = 15;
/**
 * Chance, per 10,000, of a hunt in a minute with neutral plans. Set so that
 * the real pool has the pro single deaths from 14:00 (K63: 4.2 a game, E0).
 * A balance constant.
 */
const HUNT_CHANCE = 2000;
/** What each point of a team's aggression above 50 adds to it, per 10,000 of it. */
const CHANCE_PER_AGGRESSION = 100;
/**
 * Points of the edge per point above 50 of the team's mean vision,
 * anticipation and positioning (hard to catch) and of its aggression (out
 * hunting). A balance constant.
 */
const POINTS_PER_POINT = 1500;

const mean = (values: Readonly<Record<Role, number>>) =>
	idiv(
		ROLES.reduce((sum, role) => sum + values[role], 0),
		ROLES.length,
	);

/** The chance of a hunt in the current minute, per 10,000. */
export function huntChance(state: MatchState) {
	const drive = (side: Side) =>
		(state.context[side].aggression - 50) * CHANCE_PER_AGGRESSION;
	const scale = 10_000 + drive("blue") + drive("red");
	const chance = plannedChance(
		state,
		"hunt",
		idiv(HUNT_CHANCE * (scale < 0 ? 0 : scale), 10_000),
	);
	return chance > 10_000 ? 10_000 : chance;
}

const points = (value: number) => (value - 50) * POINTS_PER_POINT;

/** What a side's mean vision brings to a hunt or an invade (V17, E5). */
export const visionCause = (state: MatchState, side: Side): MatchCause => ({
	key: "vision",
	points: points(mean(state.context[side].vision)),
});

/**
 * What each side brings to a hunt on top of its profile (V17). Not its plan:
 * looking for hunts brings more of them to both teams (`huntChance`), and who
 * catches whom is the players' (#2022).
 */
function causes(state: MatchState, side: Side): MatchCause[] {
	const { anticipation, positioning, aggression } = state.context[side];
	return [
		visionCause(state, side),
		{ key: "anticipation", points: points(mean(anticipation)) },
		{ key: "positioning", points: points(positioning) },
		{ key: "aggression", points: points(aggression) },
	];
}

/**
 * Where the victim is caught: a laner of top, mid or bot in his lane; a
 * jungler or a support in his side's jungle, toward the next objective.
 */
function zoneOf(
	state: MatchState,
	victim: Role,
	side: Side,
): MatchEvent["zone"] {
	if (victim === "top" || victim === "mid" || victim === "bot")
		return `lane-${victim}`;
	const { dragon, baron } = pitTimers(state);
	return `jungle-${side}-${dragon.at <= baron.at ? "bot" : "top"}`;
}

/**
 * The hunts of a game on `calendar`. With dives, a share of the hunts a laner
 * wins is left to them (E4): the dive is that catch, under a tower. The roll
 * comes last on the hunt's own stream, so it moves no other draw.
 */
export const huntContest = ({
	diveHunts,
}: Pick<Calendar, "diveHunts">): Contest => ({
	id: CONTEST_IDS.hunt,
	due: (state) => state.minute >= FIRST_MINUTE,
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		const up = {
			blue: aliveRoles(state, "blue", at),
			red: aliveRoles(state, "red", at),
		};
		const chase = chaseOf(standing(state, at));
		if (!roll(rng, huntChance(state) + (chase?.chance ?? 0))) return [];
		const result = edge(
			state,
			"jungle",
			{ blue: causes(state, "blue"), red: causes(state, "red") },
			undefined,
			at,
		);
		const winner: Side = roll(rng, result.blue) ? "blue" : "red";
		const loser = other(winner);
		const hunters = up[winner];
		const slot = { contest: CONTEST_IDS.hunt, event: 0, kill: 0 };
		const victim = huntVictim(state, loser, slot, up[loser]);
		// A hunt needs someone up on each side (V12).
		if (victim === undefined || hunters.length === 0) return [];
		const { killer, assists } = attribute(
			state,
			winner,
			{ kind: "hunt" },
			slot,
			hunters,
		);
		if (killer !== "jungle" && roll(rng, diveHunts)) return [];
		const { first, kills, marks } = caught(state, chase, winner, second, up, {
			first: victim,
			kills: [kill(state, winner, killer, victim, assists)],
		});
		const { kill: killGold, assist } = state.context.rules.economy;
		const earned = kills.length * (killGold + assist);
		return [
			{
				kind: "kill",
				side: winner,
				zone: zoneOf(state, first, loser),
				second,
				kills,
				gold: { blue: 0, red: 0, [winner]: earned },
				...withMarks(outcome(result, winner), marks),
			},
		];
	},
});

/** The hunts without dives: every hunt a side wins ends in its kill. */
export const HUNT_CONTEST: Contest = huntContest({ diveHunts: 0 });
