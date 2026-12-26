import { proFights } from "../../content/pro-fights";
import plays from "../../content/real/pro-plays.json";
import towers from "../../content/real/pro-towers.json";
import { idiv } from "../../math/int";
import { LANES, type MatchState } from "../state";

/** The first second with fights (#1465). */
const FIGHTS_FROM = 120;
const SCALE = 10_000;

/** The minute of the game that holds 2:00: the first one with fights. */
export const FIRST_FIGHT_MINUTE = 3;

const [early = [0, 0, 1], mid = [0, 0, 1], late = [0, 0, 1]] = plays.fightRate;
/** Fights and seconds of the pros from 14:00, where the base chance was tuned. */
const REFERENCE = {
	fights: (mid[0] as number) + (late[0] as number),
	seconds: (mid[2] as number) + (late[2] as number),
};

/** The pros' early skirmishes: off the lanes and without a gank kill (K20, #1535). */
const EARLY_FIGHTS = plays.earlyTrades.flat().reduce((sum, n) => sum + n, 0);

/** Where the spans of `pro-fights.json`'s `rate` start: 14:00, 22:00 and 28:00 (#2005). */
const LATE_STARTS = [840, 1320, 1680] as const;
/**
 * Fights of two or more deaths the game gets in each late span over those its
 * shape asks for, per 10,000: a lone kill beside a fight, a chase that takes
 * two and the ultimates that call for a fight make some more.
 *
 * Counted in 4,000 games of the real pool (seeds 12,000 to 15,999) with those
 * rates as the shape, 0.194, 0.277 and 0.350 a minute: 6954, 6800 and 6668
 * fights, 0.217, 0.299 and 0.380. Seeds 16,000 to 19,999, which set none of
 * them, check the result.
 */
export const LATE_GOT = [11_180, 10_801, 10_842] as const;

/** The chance that gives `fights` in `seconds`, per 10,000 of the base (`REFERENCE`), over what the game gets of it in the late `span` (`LATE_GOT`). */
const shapeOf = (fights: number, seconds: number, span: number) =>
	idiv(
		idiv(fights * REFERENCE.seconds * SCALE, seconds * REFERENCE.fights) *
			SCALE,
		LATE_GOT[span] ?? SCALE,
	);

/**
 * The fight chance at second `now` of the game, per 10,000 of the base: the
 * pros' fights of two or more deaths per minute over their rate from 14:00 on
 * (plan 45, #1465). The base keeps the level of the fights from 14:00; the
 * spans give their shape: from 14:00 the pros go from 1.9 fights each 10
 * minutes to 3.5 at 28:00, and `LATE_GOT` keeps the level (#2005).
 * Before 14:00 only the skirmishes of `earlyTrades` count: the lanes make
 * the fights all in a lane (the sim had 0.35–0.40 per 10 minutes before this
 * contest started at 2:00; the pros, 0.41) and the ganks' trades those with
 * a gank kill (#1535).
 */
export function phaseShape(now: number): number {
	if (now < FIGHTS_FROM) return 0;
	const span = LATE_STARTS.filter((start) => now >= start).length - 1;
	const [fights, seconds] = proFights.rate[span] ?? [
		EARLY_FIGHTS,
		early[2] ?? 1,
	];
	return shapeOf(fights, seconds, span);
}

/** Seconds after an inhibitor falls in which the fights are those after one (#1848). */
const AFTER_INHIBITOR = 30;
/** Where the pros' sample of them starts. */
const LATE_FROM = 1500;

/**
 * The fight chance after an inhibitor, per 10,000 of the base: the pros'
 * fights in the 30 s after one fell from 25:00 with its defenders up, over
 * their rate from 14:00 (`pro-towers.json`, `inhibitorFights`, #1848). They
 * fight 2.4 times as often as in the rest from 25:00: the defenders
 * come out to hold their base. The game gets as many more of them as in the
 * rest of the last span (#2027).
 */
const INHIBITOR_SHAPE = shapeOf(
	towers.inhibitorFights.fights,
	towers.inhibitorFights.seconds,
	LATE_STARTS.length - 1,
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
 * (#1848), their rate of the span otherwise (`phaseShape`). One that fell
 * before 25:00 does not count, as in the pros' sample.
 */
export function fightShape(state: MatchState, now: number): number {
	return inhibitorJustFell(state, now) ? INHIBITOR_SHAPE : phaseShape(now);
}
