import { expect, it } from "vitest";
import { proFights } from "../content/pro-fights";
import plays from "../content/real/pro-plays.json";
import { lazy } from "../test/lazy";
import { ASSIST_WINDOW } from "./contests/fights";
import { CENTRE, fightEvents, nearPro, styled } from "./fixtures/trades";
import { recordMultikills } from "./multikills";

type Fights = ReturnType<typeof fightEvents>;

// The samples several tests read, drawn once for the file (#1950).
/** 12,000 fights at 30:00 between two teams at the centre. */
const late = lazy(() => fightEvents(styled(CENTRE, CENTRE, 30), 12_000));
/**
 * The fights at 20:00 of 40,000 games, about 8,500, in blocks: both teams at
 * the centre, more aggressive and better positioned. Since #2005 fewer minutes
 * have a fight at 20:00: in 4,000 games the small tilt of the trades was lost
 * in the noise, and in these it is four standard errors.
 */
const tilted = (aggression: number, positioning: number) =>
	Array.from({ length: 4 }, (_, block) =>
		lazy(() =>
			scores(
				fightEvents(styled(aggression, positioning), 10_000, block * 10_000),
			),
		),
	);
const centred = tilted(CENTRE, CENTRE);
const aggressive = tilted(CENTRE + 10, CENTRE);
const positioned = tilted(CENTRE, CENTRE + 10);

// Played before the tests that read them, so none pays for them all.
it.each(
	Object.entries({ centred, aggressive, positioned }).flatMap(
		([name, blocks]) =>
			blocks.map((fights, block) => [name, block, fights] as const),
	),
)("plays the %s fights, block %i", (_, __, fights) => {
	expect(fights().length).toBeGreaterThan(1_000);
});

/** Mean of the loser's or the winner's deaths over the blocks. */
function mean(blocks: typeof centred, deaths: "lost" | "traded") {
	const drawn = blocks.flatMap((fights) => fights());
	return drawn.reduce((sum, f) => sum + f[deaths], 0) / drawn.length;
}

/** Each fight as the loser's and the winner's deaths. */
function scores(fights: Fights) {
	return fights.map(({ event, losers }) => {
		const lost = event.kills.filter((k) => losers.has(k.victim)).length;
		return { lost, traded: event.kills.length - lost };
	});
}

const [fights14, fights25] = proFights.scores;

/**
 * The sim's fights at `minute` against the pros' fights of two or more
 * deaths of one phase (`pro-fights.json`): each score of the loser losing 1
 * to 3 within four standard errors of the pros' share.
 */
function followsPhase(
	minute: number,
	fights: Fights,
	table: readonly (readonly number[])[],
) {
	const drawn = scores(fights);
	expect(drawn.every(({ lost, traded }) => lost + traded >= 2)).toBe(true);
	const pro = table.flat().reduce((sum, n) => sum + n, 0);
	table.slice(0, 3).forEach((row, index) => {
		row.forEach((count, traded) => {
			const n = drawn.filter(
				(fight) => fight.lost === index + 1 && fight.traded === traded,
			).length;
			nearPro(
				(n * 100) / drawn.length,
				(count * 100) / pro,
				drawn.length,
				`minute ${minute}, lost ${index + 1}, traded ${traded}`,
			);
		});
	});
	return drawn;
}

it("from 14:00 to 25:00 a fight's score follows the pros' fights of two or more deaths of that phase (#1471)", () => {
	followsPhase(20, fightEvents(styled(CENTRE, CENTRE), 12_000), fights14);
});

it("from 25:00 a fight's score follows the pros' late fights: more dead and more aces (#1471)", () => {
	const drawn = followsPhase(30, late(), fights25);
	// Even fights happen, as with the pros.
	expect(drawn.some(({ lost, traded }) => lost === traded)).toBe(true);
	const aces = (table: readonly (readonly number[])[]) =>
		(table[4] ?? []).reduce((sum, n) => sum + n, 0) /
		table.flat().reduce((sum, n) => sum + n, 0);
	const share = drawn.filter(({ lost }) => lost === 5).length / drawn.length;
	nearPro(share * 100, aces(fights25) * 100, drawn.length, "aces");
	expect(aces(fights25)).toBeGreaterThan(aces(fights14));
});

it("an ace from 14:00 is one player's pentakill as often as the pros' aces (#1471)", () => {
	// Leaguepedia: 277 pentakills in 13,607 games of 2021–2025, over the aces
	// (a side losing five in a fight) per game of the 2026 timelines.
	const proAces = [fights14[4], fights25[4], plays.earlyTrades[4]]
		.flatMap((row) => row ?? [])
		.reduce<number>((sum, n) => sum + n, 0);
	const games = Object.values(proFights.games).reduce<number>(
		(sum, n) => sum + (n ?? 0),
		0,
	);
	const want = (277 * games * 100) / (13_607 * proAces);
	const aces = late().filter(
		({ event, losers }) =>
			event.kills.filter((k) => losers.has(k.victim)).length === 5,
	);
	expect(aces.length).toBeGreaterThan(600);
	const pentas = aces.filter(({ event }) =>
		recordMultikills({ ...event, game: 1, minute: 30 }).kills.some(
			(k) => k.multikill === 5,
		),
	).length;
	nearPro((pentas * 100) / aces.length, want, aces.length, "pentakills");
});

it("aggressive teams lose more players in a fight, a well positioned loser fewer (#1471)", () => {
	const centre = mean(centred, "lost");
	expect(mean(aggressive, "lost")).toBeGreaterThan(centre);
	expect(mean(positioned, "lost")).toBeLessThan(centre);
});

it("aggressive teams trade more, a well positioned winner less: a small tilt over the pro table (#1396)", () => {
	const centre = mean(centred, "traded");
	expect(mean(aggressive, "traded")).toBeGreaterThan(centre);
	expect(mean(positioned, "traded")).toBeLessThan(centre);
});

it("the most passive teams against the best positioned winner trade nothing, without a negative chance", () => {
	// Aggression 5 on both sides and positioning 100 put the exchange chance
	// under zero: the tilt stops at zero, so the winner loses nobody (review
	// of #1475).
	const drawn = scores(fightEvents(styled(5, 100), 2_000));
	expect(drawn.length).toBeGreaterThan(100);
	expect(drawn.every(({ traded }) => traded === 0)).toBe(true);
});

it("the seconds between one death and the next follow the pros (#1467)", () => {
	// `pro-plays.json`, `deathGaps`: from 0 to 15 s, in the fights from 14:00.
	const gaps = fightEvents(styled(CENTRE, CENTRE), 6_000).flatMap(({ event }) =>
		event.kills.slice(1).map((kill, index) => {
			const before = event.kills[index]?.fightSecond ?? 0;
			return (kill.fightSecond ?? 0) - before;
		}),
	);
	const pro = plays.deathGaps.reduce((sum, n) => sum + n, 0);
	expect(gaps.length).toBeGreaterThan(2_000);
	plays.deathGaps.forEach((count, gap) => {
		const n = gaps.filter((g) => g === gap).length;
		nearPro(
			(n * 100) / gaps.length,
			(count * 100) / pro,
			gaps.length,
			`gap ${gap}`,
		);
	});
});

it("a fight's kills are in order, and nobody kills or assists after falling (#1467)", () => {
	for (const { event } of fightEvents(styled(CENTRE, CENTRE), 3_000)) {
		const fell = new Map<string, number>();
		let last = 0;
		for (const kill of event.kills) {
			const second = kill.fightSecond ?? 0;
			expect(second).toBeGreaterThanOrEqual(last);
			last = second;
			expect(fell.has(kill.killer)).toBe(false);
			for (const helper of kill.assists) {
				const died = fell.get(helper);
				if (died !== undefined)
					expect(second - died).toBeLessThanOrEqual(ASSIST_WINDOW);
			}
			expect(fell.has(kill.victim)).toBe(false);
			fell.set(kill.victim, second);
		}
	}
});

it("before 14:00 a fight's score follows the pros' skirmishes off the lanes, even ones included (K20)", () => {
	// `pro-plays.json`, `earlyTrades`: the fights of two or more deaths from
	// 2:00 to 14:00 not all in a lane, by the loser's deaths and the winner's.
	const drawn = scores(fightEvents(styled(CENTRE, CENTRE, 10), 12_000));
	expect(drawn.every(({ lost, traded }) => lost + traded >= 2)).toBe(true);
	const pro = plays.earlyTrades.flat().reduce((sum, n) => sum + n, 0);
	plays.earlyTrades.slice(0, 3).forEach((row, index) => {
		row.forEach((count, traded) => {
			const n = drawn.filter(
				(fight) => fight.lost === index + 1 && fight.traded === traded,
			).length;
			nearPro(
				(n * 100) / drawn.length,
				(count * 100) / pro,
				drawn.length,
				`lost ${index + 1}, traded ${traded}`,
			);
		});
	});
});
