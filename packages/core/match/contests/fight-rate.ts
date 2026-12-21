import plays from "../../content/real/pro-plays.json";
import towers from "../../content/real/pro-towers.json";
import { idiv } from "../../math/int";
import { LANES, type MatchState } from "../state";

/** Where the phases of the pro fight rate start: 2:00, 14:00 and 25:00 (#1465). */
const PHASE_STARTS = [120, 840, 1500] as const;
const SCALE = 10_000;

/** The minute of the game that holds 2:00: the first one with fights. */
export const FIRST_FIGHT_MINUTE = 3;

const [, mid = [0, 0, 1], late = [0, 0, 1]] = plays.fightRate;
/** Fights and seconds of the pros from 14:00, where the base chance was tuned. */
const REFERENCE = {
	fights: (mid[0] as number) + (late[0] as number),
	seconds: (mid[2] as number) + (late[2] as number),
};

/** The pros' early skirmishes: off the lanes and without a gank kill (K20, #1535). */
const EARLY_FIGHTS = plays.earlyTrades.flat().reduce((sum, n) => sum + n, 0);

/**
 * The fight chance at second `now` of the game, per 10,000 of the base: the
 * pros' fights of two or more deaths per minute in its phase (from 2:00, from
 * 14:00 and from 25:00) over their rate from 14:00 on (plan 45, #1465). The
 * base keeps the level of the fights from 14:00; the phases give their shape.
 * Before 14:00 only the skirmishes of `earlyTrades` count: the lanes make
 * the fights all in a lane (the sim had 0.35–0.40 per 10 minutes before this
 * contest started at 2:00; the pros, 0.41) and the ganks' trades those with
 * a gank kill (#1535).
 */
export function phaseShape(now: number): number {
	let phase = -1;
	PHASE_STARTS.forEach((start, index) => {
		if (now >= start) phase = index;
	});
	const row = plays.fightRate[phase];
	if (!row) return 0;
	const [fights = 0, , seconds = 1] = row;
	const own = phase === 0 ? EARLY_FIGHTS : fights;
	return idiv(own * REFERENCE.seconds * SCALE, seconds * REFERENCE.fights);
}

/** Seconds after an inhibitor falls in which the fights are those after one (#1848). */
const AFTER_INHIBITOR = 30;
const LATE_FROM = PHASE_STARTS[2];

/**
 * The fight chance after an inhibitor, per 10,000 of the base: the pros'
 * fights in the 30 s after one fell from 25:00 with its defenders up, over
 * their rate from 14:00 (`pro-towers.json`, `inhibitorFights`, #1848). They
 * fight 2.4 times as often as in the rest of the late game: the defenders
 * come out to hold their base.
 */
const INHIBITOR_SHAPE = idiv(
	towers.inhibitorFights.fights * REFERENCE.seconds * SCALE,
	towers.inhibitorFights.seconds * REFERENCE.fights,
);

/** Whether an inhibitor of either side fell from 25:00 in the 30 s up to `now`. */
function inhibitorJustFell(state: MatchState, now: number) {
	return (["blue", "red"] as const).some((side) =>
		LANES.some((lane) => {
			const { second } = state[side].inhibitorFalls[lane];
			return (
				second >= LATE_FROM && second <= now && now < second + AFTER_INHIBITOR
			);
		}),
	);
}

/**
 * The fight chance at second `now` of `state`, per 10,000 of the base: the
 * pros' rate after an inhibitor for 30 s after one falls from 25:00
 * (#1848), their rate of the phase otherwise (`phaseShape`). One that fell
 * before 25:00 does not count, as in the pros' sample.
 */
export function fightShape(state: MatchState, now: number): number {
	return inhibitorJustFell(state, now) ? INHIBITOR_SHAPE : phaseShape(now);
}
