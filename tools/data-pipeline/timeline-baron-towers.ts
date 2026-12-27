import type { RealProBase } from "@rift-legends/contracts/real-pro-base";
import { buffOf } from "./timeline-base-sieges.ts";
import {
	conversionWindow,
	fightsOf,
	fightWinner,
	hasNumbers,
	playersUp,
} from "./timeline-stats.ts";
import type { GameDigest, Lane, Team } from "./timelines.ts";

// The outer and inner towers the pros take with the baron's buff (#2027): how
// often one falls per second it stands exposed, and how often a fight won with
// it is followed by an inner one, and by a second.

type BaronTowers = RealProBase["baronTowers"];
type Count = [number, number];

const lanes: readonly Lane[] = ["top", "mid", "bot"];
const teams: readonly Team[] = [100, 200];
/** Where the spans of the inner towers start; no baron falls before the first. */
const spans = [20 * 60, 25 * 60, 30 * 60];
const from = spans[0] ?? 0;

/** When the outer and the inner tower of each lane of `team`'s rival fall. */
export const towersOf = (game: GameDigest, team: Team) =>
	lanes.map((lane) => {
		const fall = (tier: number) =>
			game.turrets.find(
				([, owner, where, level]) =>
					owner !== team && where === lane && level === tier,
			)?.[0] ?? Number.POSITIVE_INFINITY;
		return { outer: fall(1), inner: fall(2) };
	});

type Towers = ReturnType<typeof towersOf>;

/** Adds to `rate` the towers that stood at `second`, by when each falls, and those that fell in it. */
export function addSecond(
	rate: Count | undefined,
	falls: readonly number[],
	second: number,
) {
	if (!rate) return;
	rate[0] += falls.filter((fall) => fall === second).length;
	rate[1] += falls.length;
}

/** Adds the towers `team` had in reach each second with the buff, and those that fell. */
function countPace(
	{ outer, inner, innerBySpan }: BaronTowers,
	game: GameDigest,
	team: Team,
	towers: Towers,
) {
	const up = playersUp(game);
	for (let second = from; second <= game.end; second++) {
		if (buffOf(game, team, second) !== "buffed") continue;
		const exposed = towers
			.filter((tower) => tower.outer < second && second <= tower.inner)
			.map((tower) => tower.inner);
		const span = spans.filter((start) => second >= start).length - 1;
		const numbers = hasNumbers(up, team, second - 1);
		const bySpan = innerBySpan[numbers ? "numbers" : "even"];
		addSecond(bySpan[span], exposed, second);
		if (numbers) continue;
		const open = towers.filter((tower) => tower.inner < second).length;
		addSecond(inner[open], exposed, second);
		const standing = towers.map((tower) => tower.outer);
		addSecond(
			outer,
			standing.filter((fall) => second <= fall),
			second,
		);
	}
}

/** Adds the fights `team` won with the buff and an inner tower exposed at their last death, and the inner ones that followed. */
function countFights(
	{ afterFight, second }: BaronTowers,
	game: GameDigest,
	team: Team,
	towers: Towers,
) {
	const count = (share: Count | undefined, part: boolean) => {
		if (!share) return;
		share[1]++;
		if (part) share[0]++;
	};
	for (const deaths of fightsOf(game.deaths)) {
		const last = deaths.at(-1)?.[0] ?? 0;
		if (deaths.length < 2 || fightWinner(deaths) !== team) continue;
		if (buffOf(game, team, last) !== "buffed") continue;
		if (!towers.some(({ outer, inner }) => outer <= last && last < inner))
			continue;
		const open = towers.filter(({ inner }) => inner <= last).length;
		const fell = towers.filter(
			({ inner }) => last < inner && inner <= last + conversionWindow,
		).length;
		count(afterFight[open], fell > 0);
		if (fell > 0) count(second[open], fell > 1);
	}
}

/** The outer and inner towers taken with the baron's buff (#2027). */
export function baronTowers(games: readonly GameDigest[]): BaronTowers {
	const none = (): Count => [0, 0];
	const found: BaronTowers = {
		outer: none(),
		inner: [none(), none(), none()],
		innerBySpan: {
			even: [none(), none(), none()],
			numbers: [none(), none(), none()],
		},
		afterFight: [none(), none(), none()],
		second: [none(), none()],
	};
	for (const game of games)
		for (const team of teams) {
			const towers = towersOf(game, team);
			countPace(found, game, team, towers);
			countFights(found, game, team, towers);
		}
	return found;
}
