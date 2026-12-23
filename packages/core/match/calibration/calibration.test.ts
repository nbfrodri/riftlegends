import { MATCH_EVENTS, ROLES, type Role } from "@rift-legends/contracts";
import { beforeAll, describe, expect, it, test } from "vitest";
import { loadRealContent } from "../../content/real";
import timelines from "../../content/real/timelines.json";
import { lazy } from "../../test/lazy";
import { CHAMPION_KINDS, PRO_BY_KIND } from "../champion-kind";
import { edge } from "../contests/edge";
import { fictionalMatchContent } from "../fixtures/content";
import { createMatch } from "../state";
import type { Game } from "./bands";
import { baronsPerGame, proBarons } from "./barons";
import { evenBuffedInhibitors } from "./buffed-inhibitors";
import {
	championRatios,
	K73_BANDS,
	K73_LABELS,
	K73_RATIOS,
} from "./champion-deaths";
import { comebacks } from "./comebacks";
import { crossingGain, K9_ROWS, proDraftGain } from "./crossings";
import { killerFit } from "./killer-fit";
import { matchupProbes } from "./knowledge";
import { lanePressureOf, lanePressureParts } from "./lane-pressure";
import { leadSample } from "./leads";
import { levelRows } from "./levels";
import { paceAggregate } from "./pace";
import { pressureSample, pressureSetups } from "./pressure";
import {
	ACES,
	COMEBACKS,
	CS_PER_MINUTE,
	DAMAGE_BY_LENGTH,
	DAMAGE_SHARE,
	DEATH_SHARE,
	GOLD_SHARE,
	PIT_SIDE_PRO,
	PRO_DPM,
	PRO_GOLD,
	proShares,
	SHUTDOWNS,
	SNOWBALL,
	STREAKS,
	VISION_30,
} from "./pro-bands";
import { sample, scenario } from "./scenarios";
import { PITS, sideEdge } from "./sides";
import { skirmishingOf, skirmishingParts } from "./skirmishing";
import { snowball } from "./snowball";
import { soulRates } from "./souls";
import { flashProbes, usesPer30 } from "./spells";
import { ultimateProbes } from "./ultimates";

// Monte Carlo bands of plan 08. Seeds are fixed, so each run is the
// same sample: a failure means a change moved the balance, never bad luck.

const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
const at = (values: number[], share: number) => {
	const list = sorted(values);
	return list[(list.length * share - ((list.length * share) % 1)) | 0] ?? 0;
};
const gap = (a: number, b: number) => (a > b ? a - b : b - a);
const rate = <T>(list: readonly T[], test: (item: T) => boolean) =>
	list.filter(test).length / list.length;

const POOLS = ["control", "packaged", "real-champions", "real"] as const;

/** One limit of a band. */
type Limit = { readonly min: number } | { readonly max: number };
/** Whether the sim meets a limit; one it still misses is a `test.fails`. */
type Status = "holds" | "misses";

/**
 * One limit of a band as its own test, with the measured value in the message.
 * A limit the sim misses is a `test.fails`, so it warns once it starts to hold;
 * a value that is not a number is caught by each band's finite test.
 */
function bandTest(
	name: string,
	value: () => number,
	limit: Limit,
	status: Status,
) {
	(status === "misses" ? test.fails : test)(name, () => {
		const measured = value();
		const message = `${name}: measured ${measured}`;
		if ("min" in limit)
			expect(measured, message).toBeGreaterThanOrEqual(limit.min);
		else expect(measured, message).toBeLessThanOrEqual(limit.max);
	});
}

it("A4 · uses real teams, players and champions", () => {
	const { draft, match, blue, red } = scenario(0, 253, "real");
	const real = loadRealContent();
	expect(blue.team).not.toBe(red.team);
	for (const lineup of [blue, red]) {
		expect(real.match.teams.map(({ id }) => id)).toContain(lineup.team);
		expect(match.teams.find(({ id }) => id === lineup.team)).toEqual(
			real.match.teams.find(({ id }) => id === lineup.team),
		);
		for (const role of ROLES) {
			const player = draft.players.find(
				(p) => p.team === lineup.team && p.role === role,
			);
			expect(real.draft.players).toContainEqual(player);
			expect(match.players.find((p) => p.id === player?.id)).toEqual(
				real.match.players.find((p) => p.id === player?.id),
			);
			expect(real.draft.champions).toContainEqual(
				draft.champions.find((c) => c.id === lineup.roles[role]),
			);
		}
	}
});

// K4 on the fictional content, in a lone game: total gold, as the pros' frame
// at 20:00 (user, 22-12). 24 % of the games trail by 3,000 (seeds outside the
// test), so 7,000 leave some 1,680, three standard errors over the 1,500 the
// rate needs (user, 12-12).
describe("K4 · minute-20 comebacks from at least 3,000 gold down (fictional lone game, 7,000 games)", () => {
	const lone = lazy(() => comebacks(fictionalMatchContent, 7000));
	const won = () => (lone().comebacks * 100) / lone().trailed;
	it("K4 · more than 1,500 games trail, and the trailing team wins at least 7 %", () => {
		expect(lone().trailed).toBeGreaterThan(1500);
		expect(won()).toBeGreaterThanOrEqual(COMEBACKS.min);
	}, 600_000);
	bandTest(
		"K4 · the trailing team wins at most 15 %",
		won,
		{ max: COMEBACKS.max },
		"holds",
	);
});

// Estimated band (decision 6 of #762): equal control teams, one mid at 30
// against the same mid at 60, in the decisive game 5 of a final.
// Three report blocks of 2,400 pairs each, in parts of 150 (user, 15-12).
describe("K30 · individual pressure (#767)", () => {
	const sample = pressureSample(
		2400,
		30,
		{ game: 5, decisive: true, stage: "final" },
		150,
		[0, 4000, 8000],
	);
	const final = sample.probes;

	it.each(sample.parts)(
		"K30 · plays the pairs from seed $from to $to",
		({ from, to, pairs }) => {
			expect(pairs()).toHaveLength(to - from);
		},
		60_000,
	);

	it("K30 · the team with the low-composure mid wins 1–6 pp less in the decisive game of a final (estimated, 7,200 pairs)", () => {
		const { loss } = final();
		expect(loss, `measured ${loss}`).toBeGreaterThanOrEqual(1);
		expect(loss, `measured ${loss}`).toBeLessThanOrEqual(6);
	}, 60_000);

	it("K30 · the mid's paired rating change has a 95% interval below zero (7,200 pairs)", () => {
		const { probed, marginSquared } = final();
		// mean + margin < 0, without a square root.
		expect(probed).toBeLessThan(0);
		expect(probed ** 2).toBeGreaterThan(marginSquared);
	}, 60_000);

	it.each(["mid", "top"] as const)(
		"K30 · lowering team a’s %s composure only lowers that lane’s win chance (300 seeds)",
		(role) => {
			for (let seed = 0; seed < 300; seed++) {
				const [low, base] = pressureSetups(
					seed,
					30,
					{
						game: 5,
						decisive: true,
						stage: "final",
					},
					role,
				);
				const a = createMatch(low);
				const b = createMatch(base);
				for (const lane of ["top", "mid", "bot"] as const) {
					const chance = (state: typeof a) => {
						const { blue } = edge(state, "lane", {}, lane);
						return state.context.blue.team === "a" ? blue : 10_000 - blue;
					};
					if (lane === role) expect(chance(a)).toBeLessThan(chance(b));
					else expect(chance(a)).toBe(chance(b));
				}
			}
		},
		60_000,
	);

	it("K30 · in game 1 of the regular stage, nothing changes", () => {
		// Composure only enters a game through the mental edge, so a low one
		// that leaves the edge as it is changes nothing. The two cases above
		// play the whole path, from the edge to the result (#1205).
		for (let seed = 0; seed < 100; seed++) {
			const [low, base] = pressureSetups(seed, 30, {
				game: 1,
				decisive: false,
				stage: "regular",
			});
			expect(low.mental).toEqual(base.mental);
		}
	});
});

describe("K9 · identity crossings (#351, plan 41)", () => {
	// 2,000 pairs per row, 1,000 per favoured side: the same seed and lineups
	// with the row as it is and with only that row at zero in `edge`. Few games
	// change winner (under 5 % at a scale of 8), so the gain has a standard
	// error of about 0.5 pp. Floors and ceilings of plan 41, §4.3: 0.5 pp for a
	// row that measures 1.5 pp or more, 0 (it does not turn) for the rest, and
	// the pro ceiling where the pro gives one. Pick over a blind team and tempo
	// over scaling stay out: their effect is under what K9 tells (K59 covers
	// the first; K15 will cover the second).
	// Front-to-back over engage lands on its ceiling since #1397 (1.9 pp on
	// 1,000 pairs, 1.43 on 4,000, as before): measured on 4,000 pairs,
	// approved by the user (12-12).
	const LARGE = new Set(["front-to-back over engage"]);
	for (const entry of K9_ROWS) {
		const { band } = entry;
		if (!band) continue;
		const pairs = LARGE.has(entry.name) ? 4000 : 1000;
		const size = pairs === 1000 ? "" : " (4,000 pairs)";
		test(`K9 · ${entry.name}: the favoured team wins ${band.min}–${band.max} pp more with its row${size}`, () => {
			const gain = crossingGain(entry, pairs);
			const message = `${entry.name}: measured ${gain} pp`;
			expect(gain, message).toBeGreaterThanOrEqual(band.min);
			expect(gain, message).toBeLessThanOrEqual(band.max);
		}, 600_000);
	}
});

describe("K59 · crossings in the pro drafts (plan 41)", () => {
	// The 2026 pro drafts the crossing table favours, with the real champions
	// and equal players, two seeds each, with the crossings and with every row
	// at zero. The pro favoured side wins 0.9 pp over what its strength
	// expected, at most 2.9 (95 %, plan 41, §3.3).
	it("K59 · the side the table favours wins 0–2.9 pp more with the crossings", () => {
		const { gain, games } = proDraftGain(2);
		expect(games).toBeGreaterThan(3000);
		expect(gain, `measured ${gain} pp`).toBeGreaterThanOrEqual(0);
		expect(gain, `measured ${gain} pp`).toBeLessThanOrEqual(2.9);
	}, 600_000);
});

// Estimated band of plan 34 (#906): equal control teams, team a's mid with
// matchup knowledge 40 against the same mid at 80, 600 pairs of the same seed
// (300 per side), the mid matchup at +6 for a on half of them and -6 on the
// other half: knowledge counts whether he wins the matchup or loses it.
describe("K32 · matchup knowledge (#906)", () => {
	it("K32 · the mid at 80 wins 3–10 pp more mid lane contests than at 40 with a matchup of ±6 (estimated)", () => {
		const { gain } = matchupProbes(600, 6);
		expect(gain, `measured ${gain}`).toBeGreaterThanOrEqual(3);
		expect(gain, `measured ${gain}`).toBeLessThanOrEqual(10);
	}, 60_000);

	it("K32 · with an even matchup, nothing changes", () => {
		expect(matchupProbes(100, 0)).toEqual({ gain: 0, same: 100 });
	}, 60_000);
});

// Estimated band of plan 34 (#907): equal control teams, team a's mid with
// lane pressure 40 against the same mid at 80, pairs of the same seed, half
// per side. The gold is read on 600 pairs; the wins, a smaller effect, and the
// first contest on 4,000, played in parts so that no test plays them all.
describe("K31 · lane pressure (#907)", () => {
	const SIZE = 150;
	const parts = lanePressureParts(4000, SIZE);
	const probes = lazy(() =>
		lanePressureOf(parts.slice(0, 600 / SIZE).flatMap((p) => p.pairs())),
	);
	const wins = lazy(() => lanePressureOf(parts.flatMap((p) => p.pairs())));

	it.each(parts)(
		"K31 · plays the pairs from seed $from to $to",
		({ from, to, pairs }) => {
			expect(pairs()).toHaveLength(to - from);
		},
		60_000,
	);

	it("K31 · the mid at 80 has 150–500 more gold at minute 14 than at 40 (estimated)", () => {
		const { gold } = probes();
		expect(gold, `measured ${gold}`).toBeGreaterThanOrEqual(150);
		expect(gold, `measured ${gold}`).toBeLessThanOrEqual(500);
	}, 60_000);

	// 4.15 pp on these 4,000 pairs and 4.5 on 12,000 since the gold weighs by
	// contest (#1926); 0.48 and 0.77 before it (#1916).
	it("K31 · his team wins at least 1 pp more (estimated, 4,000 pairs)", () => {
		const { gain } = wins();
		expect(gain, `measured ${gain}`).toBeGreaterThanOrEqual(1);
	}, 60_000);

	it("K31 · his team wins at most 5 pp more (estimated, 4,000 pairs)", () => {
		const { gain } = wins();
		expect(gain, `measured ${gain}`).toBeLessThanOrEqual(5);
	}, 60_000);

	// Since E6 a roam into top or bot can come before it, and the mid's lane
	// pressure moves how often he roams (V19): the pairs with a roam before it
	// in either game, or one he is already away for, are left out (user, 13-12;
	// #1916). Nearly all pairs remain.
	it("K31 · the first mid lane contest is the same when no roam came before it", () => {
		const { sameFirst, compared } = wins();
		expect(compared).toBeGreaterThanOrEqual(3800);
		expect(sameFirst).toBe(compared);
	}, 60_000);
});

// Estimated band of plan 34 (#908): equal control teams, team a's jungler with
// skirmishing 40 against the same jungler at 80, 2,400 pairs of the same seed,
// half per side: between groups of 600 the gain goes from 2.2 to 5.2 pp, too
// near the 2 of its minimum (#1916). It also measures the share of small
// fights: 3 or fewer up on the shorter side, or in the jungle before 20:00
// (decision 2 of plan 34, approved by the user on 09-12 when the first rule
// alone gave 2.3 %).
describe("K33 · skirmishing (#908)", () => {
	const parts = skirmishingParts(2400, 150);
	const probes = lazy(() => skirmishingOf(parts.flatMap((p) => p.pairs())));

	it.each(parts)(
		"K33 · plays the pairs from seed $from to $to",
		({ from, to, pairs }) => {
			expect(pairs()).toHaveLength(to - from);
		},
		60_000,
	);

	it("K33 · the jungler at 80 wins 2–8 pp more ganks than at 40 (estimated)", () => {
		const { gain } = probes();
		expect(gain, `measured ${gain}`).toBeGreaterThanOrEqual(2);
		expect(gain, `measured ${gain}`).toBeLessThanOrEqual(8);
	}, 60_000);

	it("K33 · at least 10 % of the fights are small (decision 2)", () => {
		const { small } = probes();
		expect(small, `measured ${small}`).toBeGreaterThanOrEqual(10);
	}, 60_000);
});

describe.each(POOLS)(
	"C6: calibration with the %s pool",
	(pool) => {
		const even = sample(1000, 0, pool);
		// The bands that sit near their limit are measured on 4,000 games: 1,000
		// leave ±1.6 pp on a rate, and on P95 of the duration, P10 and P90 of the
		// winner's lead and the closing rates the 1,000 seeds decided the verdict
		// (#1133). Shared by K2 P95, K5, K6 top participation P10, K16, K18, K19,
		// K21 and K35. K18 counts a pentakill in 2 % of games (about 25 of 1,000)
		// and K19 an inhibitor in a few hundred takes: one event moved their
		// verdict.
		// Played before the tests, 1,000 games a hook: the first test to read
		// them would pay for all of them, over its 60 s on a busy machine (#1869).
		const four = [...even];
		for (const from of [1000, 2000, 3000])
			beforeAll(() => {
				four.push(...sample(1000, 0, pool, from));
			}, 60_000);
		const big = () => four;

		it("K5 · with balanced sides, blue wins 50–54 % over 4,000 games", () => {
			// 1,000 games leave ±1.6 pp of noise, close to half the band, so the
			// side rate takes 3,000 more (#339).
			const blue = rate(big(), (g) => g.winner === "blue");
			expect(blue).toBeGreaterThanOrEqual(0.5);
			expect(blue).toBeLessThanOrEqual(0.54);
		}, 600_000);

		it("K43 · the map side favours its objectives as in the pro, within 4 pp (4,000 games)", () => {
			// Blue's edge in each pit, cleared of who is stronger: half the gap of
			// the winner's share when blue wins and when red wins (#363).
			const edge = sideEdge(big());
			for (const pit of PITS) {
				expect(
					gap(edge[pit], PIT_SIDE_PRO[pit]),
					`${pit}: ${edge[pit].toFixed(1)} pp, pro ${PIT_SIDE_PRO[pit]}`,
				).toBeLessThanOrEqual(4);
			}
		}, 600_000);

		it("K2 · games last 28–34 min at the median, 95 % reach at least minute 22", () => {
			const minutes = even.map((g) => g.minutes);
			expect(at(minutes, 0.5)).toBeGreaterThanOrEqual(28);
			expect(at(minutes, 0.5)).toBeLessThanOrEqual(34);
			expect(at(minutes, 0.05)).toBeGreaterThanOrEqual(22);
		});

		bandTest(
			"K2 · 95 % of the games end by minute 45 (4,000 games)",
			() =>
				at(
					big().map((g) => g.minutes),
					0.95,
				),
			{ max: 45 },
			"holds",
		);

		it("K3 · a game has 15–30 kills at the median", () => {
			const kills = at(
				even.map((g) => g.kills),
				0.5,
			);
			expect(kills).toBeGreaterThanOrEqual(15);
			expect(kills).toBeLessThanOrEqual(30);
		});

		// Who scores them is judged on the three calibration blocks together
		// (12,000 games), in the calibrate.yml report (#1378; user, 10-12).
		it("K18 · pentakills: 1.2–3 % of games (pro 2,0 %)", () => {
			const perGame = rate(big(), (g) => g.streaks.some((s) => s.count === 5));
			expect(perGame).toBeGreaterThanOrEqual(0.012);
			expect(perGame).toBeLessThanOrEqual(0.03);
		});

		it("K18 · quadras are at least as common as pentas, and triples more than quadras", () => {
			const games = (count: number) =>
				rate(even, (g) => g.streaks.some((s) => s.count === count));
			expect(games(4)).toBeGreaterThanOrEqual(games(5));
			expect(games(3)).toBeGreaterThan(games(4));
		});

		// K23–K27 (plan 08, #508): Leaguepedia's stored Riot timelines of LCK, LEC,
		// LCS, LCP and CBLOL. K23 still reads a sample of 317 games; K24 to K27, the
		// 1,721 of `timelines.json`. Bands are the pro value ± sampling noise.
		describe("K23–K27 · special plays against pro timelines", () => {
			const plays = even.map((g) => g.plays);
			const share = (test: (p: (typeof plays)[number]) => boolean) =>
				rate(plays, test);
			const mean = (value: (p: (typeof plays)[number]) => number) =>
				plays.reduce((sum, p) => sum + value(p), 0) / plays.length;
			const firstBlood = () => plays.map((p) => p.firstBloodMinute ?? 99);
			const percent = (part: number) => `${(part * 100).toFixed(1)} %`;

			const metrics = {
				"first blood median minute": () => at(firstBlood(), 0.5),
				"first blood P90 minute": () => at(firstBlood(), 0.9),
				"assisted first blood share": () => share((p) => p.firstBloodAssisted),
				"unassisted top or mid kills per game": () => mean((p) => p.unassisted),
				"shutdowns per game": () => mean((p) => p.shutdowns),
				// In the real pool it sits at its edge (0.899 or 0.900 of 1,000 games,
				// #363), so it is read on the 4,000 (user, 10-12).
				"games with a shutdown": () =>
					rate(pool === "real" ? big() : even, (g) => g.plays.shutdowns > 0),
				// Aces are read on the 4,000 too (user, 23-12): 1,000 games do not
				// tell a pool that misses the minimum from one that meets it.
				"aces per game": () =>
					big().reduce((sum, g) => sum + g.plays.aces, 0) / big().length,
				"games with an ace": () => rate(big(), (g) => g.plays.aces > 0),
				// On 1,000 games the real-champions pool lands on either side of
				// 33 % (31.8 to 32.7 on the blocks of 4,000), so the streaks are
				// read on the 4,000 (22-12).
				"games with a streak of 5+": () =>
					rate(big(), (g) => g.plays.topSpree >= 5),
				"games with a streak of 7+": () =>
					rate(big(), (g) => g.plays.topSpree >= 7),
			} satisfies Record<string, () => number>;
			type Metric = keyof typeof metrics;

			it("K23–K27 · every play field exists and every metric is finite", () => {
				for (const p of plays) {
					expect(
						p.firstBloodMinute === null || Number.isFinite(p.firstBloodMinute),
						`firstBloodMinute is ${p.firstBloodMinute}`,
					).toBe(true);
					expect(typeof p.firstBloodAssisted, "firstBloodAssisted").toBe(
						"boolean",
					);
					for (const field of [
						"unassisted",
						"shutdowns",
						"aces",
						"topSpree",
					] as const) {
						expect(Number.isFinite(p[field]), `${field} is ${p[field]}`).toBe(
							true,
						);
					}
				}
				for (const [name, value] of Object.entries(metrics)) {
					expect(Number.isFinite(value()), `${name} is ${value()}`).toBe(true);
				}
			});

			const band = (
				name: string,
				metric: Metric,
				limit: Limit,
				status: Status,
			) => bandTest(name, metrics[metric], limit, status);

			// Since #1395 to #1467 (fewer lane kills, pro trades and early fight
			// scores) K23's median and P90 floors and K24's ceiling hold in every
			// pool.
			band(
				"K23 · first blood: median minute at least 3.5 (pro 4.5)",
				"first blood median minute",
				{ min: 3.5 },
				"holds",
			);
			band(
				"K23 · first blood: median minute at most 5.5 (pro 4.5)",
				"first blood median minute",
				{ max: 5.5 },
				"holds",
			);
			band(
				"K23 · first blood: P90 minute at least 6.5 (pro 8.8)",
				"first blood P90 minute",
				{ min: 6.5 },
				"holds",
			);
			band(
				"K23 · first blood has an assistant in at least 80 % of games (pro 89 %)",
				"assisted first blood share",
				{ min: 0.8 },
				"holds",
			);
			band(
				"K23 · first blood has an assistant in at most 95 % of games (pro 89 %)",
				"assisted first blood share",
				{ max: 0.95 },
				"holds",
			);
			band(
				"K24 · at least 0.9 unassisted top or mid kills per game (pro 1.08)",
				"unassisted top or mid kills per game",
				{ min: 0.9 },
				"holds",
			);
			band(
				"K24 · at most 1.5 unassisted top or mid kills per game (pro 1.08)",
				"unassisted top or mid kills per game",
				{ max: 1.5 },
				"holds",
			);
			band(
				"K25 · shutdowns per game at least 76 % of the pros'",
				"shutdowns per game",
				{ min: SHUTDOWNS.perGame.min },
				"holds",
			);
			band(
				"K25 · shutdowns per game at most 120 % of the pros'",
				"shutdowns per game",
				{ max: SHUTDOWNS.perGame.max },
				"holds",
			);
			band(
				"K25 · a shutdown in at least 93 % as many games as the pros'",
				"games with a shutdown",
				{ min: SHUTDOWNS.games.min },
				"holds",
			);
			band(
				`K26 · at least ${ACES.perGame.min.toFixed(2)} aces per game (pro ${ACES.perGame.pro.toFixed(2)})`,
				"aces per game",
				{ min: ACES.perGame.min },
				"holds",
			);
			band(
				`K26 · at most ${ACES.perGame.max.toFixed(2)} aces per game (pro ${ACES.perGame.pro.toFixed(2)})`,
				"aces per game",
				{ max: ACES.perGame.max },
				"holds",
			);
			band(
				`K26 · an ace in at least ${percent(ACES.games.min)} of games (pro ${percent(ACES.games.pro)})`,
				"games with an ace",
				{ min: ACES.games.min },
				"holds",
			);
			band(
				`K26 · an ace in at most ${percent(ACES.games.max)} of games (pro ${percent(ACES.games.pro)})`,
				"games with an ace",
				{ max: ACES.games.max },
				"holds",
			);
			band(
				`K27 · a streak of 5 or more in at least ${percent(STREAKS.five.min)} of games (pro ${percent(STREAKS.five.pro)})`,
				"games with a streak of 5+",
				{ min: STREAKS.five.min },
				"holds",
			);
			band(
				`K27 · a streak of 5 or more in at most ${percent(STREAKS.five.max)} of games (pro ${percent(STREAKS.five.pro)})`,
				"games with a streak of 5+",
				{ max: STREAKS.five.max },
				"holds",
			);
			band(
				`K27 · a streak of 7 or more in at least ${percent(STREAKS.seven.min)} of games (pro ${percent(STREAKS.seven.pro)})`,
				"games with a streak of 7+",
				{ min: STREAKS.seven.min },
				"holds",
			);
			band(
				`K27 · a streak of 7 or more in at most ${percent(STREAKS.seven.max)} of games (pro ${percent(STREAKS.seven.pro)})`,
				"games with a streak of 7+",
				{ max: STREAKS.seven.max },
				"holds",
			);
		});

		// #1927: the weights of `attribution/weights.ts` give back the pros' table.
		// They are fitted on the real pool, on other seeds than these.
		if (pool === "real")
			describe("who takes the next kill, as the pros (4,000 games)", () => {
				const fit = lazy(() => killerFit(big()));

				test.each([1, 2, 3, 4, 5, 6, 7])(
					"a player with %i kills (7, or more) against one with none",
					(count) => {
						const line = fit().kills[count];
						expect(line?.sim).toBeGreaterThanOrEqual(line?.min ?? Infinity);
						expect(line?.sim).toBeLessThanOrEqual(line?.max ?? 0);
					},
					600_000,
				);

				test.each([...ROLES.entries()])(
					"the share of the kills of role %i (%s)",
					(at) => {
						const line = fit().shares[at];
						expect(line?.sim).toBeGreaterThanOrEqual(line?.min ?? Infinity);
						expect(line?.sim).toBeLessThanOrEqual(line?.max ?? 0);
					},
					600_000,
				);
			});

		// K62–K71 (plan 45, E1 to E6, #1395 to #1400): ganks, lanes and grubs
		// on a variable calendar, hunts and sieges from 14:00, dives, invades, roams, against the
		// 1,721 timelines of E0 (`timelines.json`, `variety`). Gank kills and
		// plates read the real pool (user, 11-12): the base chance of a gank is
		// set on its junglers, and fictional laners at 50 of pressure earn no
		// plate. K66 checks the plates per game; by span, see the report.
		describe("K62–K71 · variety of the game against the pro (E1 to E6)", () => {
			const pro = timelines.variety;
			const variety = even.map((g) => g.variety);
			const values = (value: (v: (typeof variety)[number]) => number) =>
				variety.map(value);
			const sum = (value: (v: (typeof variety)[number]) => number) =>
				values(value).reduce((total, x) => total + x, 0);
			const mean = (value: (v: (typeof variety)[number]) => number) =>
				sum(value) / variety.length;
			const share = (kind: (typeof variety)[number]["grubs"]) =>
				rate(variety, (v) => v.grubs === kind) * 100;
			const plates = (v: (typeof variety)[number]) =>
				v.plates.reduce((sum, x) => sum + x, 0);
			const around = (
				name: string,
				value: () => number,
				centre: number,
				tolerance: number,
				status: readonly [Status, Status] = ["holds", "holds"],
			) => {
				const shown = `${name} within ${tolerance} of the pro ${centre}`;
				bandTest(
					`${shown} (at least)`,
					value,
					{ min: centre - tolerance },
					status[0],
				);
				bandTest(
					`${shown} (at most)`,
					value,
					{ max: centre + tolerance },
					status[1],
				);
			};
			const early = pro.moments.before14;
			around(
				"K62 · moments of kills before 14:00, mean",
				() => mean((v) => v.momentsBefore14),
				early.per100 / 100,
				0.75,
			);
			around(
				"K62 · moments of kills before 14:00, P10",
				() =>
					at(
						values((v) => v.momentsBefore14),
						0.1,
					),
				early.p10,
				1,
			);
			around(
				"K62 · moments of kills before 14:00, P90",
				() =>
					at(
						values((v) => v.momentsBefore14),
						0.9,
					),
				early.p90,
				1,
			);
			const all = pro.moments.all;
			around(
				"K62 · moments of kills in the game, mean",
				() => mean((v) => v.moments),
				all.per100 / 100,
				2,
			);
			around(
				"K62 · moments of kills in the game, P10",
				() =>
					at(
						values((v) => v.moments),
						0.1,
					),
				all.p10,
				2,
			);
			around(
				"K62 · moments of kills in the game, P90",
				() =>
					at(
						values((v) => v.moments),
						0.9,
					),
				all.p90,
				2,
			);
			const single = pro.single.before14;
			around(
				"K63 · single deaths before 14:00, mean",
				() => mean((v) => v.singleBefore14),
				single.per100 / 100,
				0.6,
			);
			around(
				"K63 · single deaths before 14:00, P90",
				() =>
					at(
						values((v) => v.singleBefore14),
						0.9,
					),
				single.p90,
				1,
			);
			const late = pro.single.from14;
			around(
				"K63 · single deaths from 14:00, mean",
				() => mean((v) => v.singleFrom14),
				late.per100 / 100,
				0.8,
			);
			around(
				"K63 · single deaths from 14:00, P90",
				() =>
					at(
						values((v) => v.singleFrom14),
						0.9,
					),
				late.p90,
				1,
			);
			const hunted = variety.flatMap((v) => v.hunted);
			const roles = pro.single.from14Roles;
			const deaths = Object.values(roles).reduce((sum, n) => sum + n, 0);
			for (const role of ROLES)
				around(
					`K64 · ${role} share of the hunts' victims, %`,
					() => rate(hunted, (victim) => victim === role) * 100,
					(roles[role] * 100) / deaths,
					4,
				);
			if (pool === "real") {
				const ganks = pro.ganks.per100 / 100;
				around(
					"K65 · gank kills per game, mean",
					() => mean((v) => v.proGankKills),
					ganks,
					ganks * 0.15,
				);
				// The E1 guard stays next to the E3 bands (user, 11-12: only the
				// shape by span moves to the report).
				const before15 =
					pro.plates.spans
						.slice(0, 3)
						.reduce((sum, s) => sum + s.plates100, 0) / 100;
				around(
					"K66 · plates before 15:00 per game, mean",
					() =>
						mean((v) => v.plates.slice(0, 3).reduce((sum, x) => sum + x, 0)),
					before15,
					5,
				);
				const perGame = pro.plates.perGame;
				around(
					"K66 · plates per game, mean",
					() => mean(plates),
					perGame.per100 / 100,
					5,
				);
				around(
					"K66 · plates per game, P10",
					() => at(values(plates), 0.1),
					perGame.p10,
					6,
				);
				around(
					"K66 · plates per game, P90",
					() => at(values(plates), 0.9),
					perGame.p90,
					6,
				);
				// K68 counts the kills under the victim's standing outer or inner
				// tower and the divers' deaths at the other's, as the pros (E4,
				// user, 11-12).
				const dives = pro.dives.kills.per100 / 100;
				around(
					"K68 · dive kills per game, mean",
					() => mean((v) => v.diveKills),
					dives,
					dives * 0.15,
				);
				around(
					"K68 · dive success, %",
					() => {
						const won = sum((v) => v.diveKills);
						return (won * 100) / (won + sum((v) => v.diverDeaths));
					},
					pro.dives.successBp / 100,
					8,
				);
				// K69 (E5, user 13-12): the deaths before 2:00 stand for the pros'
				// level-1 deaths, since the simulation's levels go by the minute;
				// the kills in the victim's own jungle before 14:00 count every
				// kind of play, as the pros.
				around(
					"K69 · games with a death before 2:00 (level 1), %",
					() => rate(variety, (v) => v.deathsBefore2 > 0) * 100,
					pro.invades.level1.bp / 100,
					2,
				);
				const invades = pro.invades.kills.per100 / 100;
				around(
					"K69 · kills in the victim's own jungle before 14:00 per game, mean",
					() => mean((v) => v.ownJungleKills),
					invades,
					invades * 0.15,
				);
				// K72 (#1535): of the gank kills as the pros count them (K65's
				// timelines: a laner killed in a lane before 14:00 with the
				// killer's jungler, of any kind of play), the share that is the
				// only death of its moment, within 10 pp of the pros'. On the
				// 4,000 games: 64.9 on 1,000 for a limit of 64.5, 63.5 to 63.8 on
				// the blocks of 4,000 (user, 22-12).
				around(
					"K72 · gank kills alone in their moment, % (4,000 games)",
					() => {
						const kills = (kind: "loneGankKills" | "proGankKills") =>
							big().reduce((total, g) => total + g.variety[kind], 0);
						return (kills("loneGankKills") * 100) / kills("proGankKills");
					},
					pro.loneGanks.bp / 100,
					10,
				);
				// K73 (#1548): who dies by his champion, on the 4,000 games, as
				// the pros count it: the laners' gank and dive kills per pick
				// by mobility (7-10 against 0-6) and the supports' fight deaths
				// by range (melee against ranged), within the pros' 95 %
				// intervals.
				const ratios = lazy(() =>
					championRatios(big().map((g) => g.championDeaths)),
				);
				// Deaths under the own tower are judged whole and in two parts,
				// gank kills and the rest, so a weight counted twice on one part
				// cannot hide behind the other (user, 15-12).
				// All hold since #1869: the ganks go on by their victim's mobility
				// and the melee supports' weight counts their other deaths.
				for (const ratio of K73_RATIOS) {
					const { min, max } = K73_BANDS[ratio];
					const name = `K73 · ${K73_LABELS[ratio]}`;
					bandTest(
						`${name} (at least ${min})`,
						() => ratios()[ratio],
						{ min },
						"holds",
					);
					bandTest(
						`${name} (at most ${max})`,
						() => ratios()[ratio],
						{ max },
						"holds",
					);
				}
				// K70 (E6, D1 and D2, user 13-12): every kill before 14:00 in
				// another lane with the killer's mid (top or bot) or support (top
				// or mid), of any kind of play, as the pros: the roams and the
				// ganks the roamer joins.
				const roams = pro.roams.per100 / 100;
				around(
					"K70 · roam kills before 14:00 per game, mean",
					() => mean((v) => v.roamKills),
					roams,
					roams * 0.15,
				);
			}
			// K71 (plan 45 §7, after E6): no kind of event comes the same number
			// of times in 95 % of the games, but the nexus and the herald (and
			// the grubs, one group the pros take in 99 % of the games: user,
			// 13-12, D4), and the lanes: 12 a game by design, one skipped only
			// when nobody of it is up (user, 14-12, #1535); the median game has
			// 13 kinds or more.
			it("K71 · no kind of event has the same count in 95 % of the games, but the nexus, the herald, the grubs and the lanes", () => {
				const fixed = MATCH_EVENTS.filter(
					(kind) => !["nexus", "herald", "grub", "lane"].includes(kind),
				).filter((kind) => {
					const counts = new Map<number, number>();
					for (const v of variety) {
						const n = v.kinds[kind] ?? 0;
						counts.set(n, (counts.get(n) ?? 0) + 1);
					}
					const most = [...counts.values()].reduce(
						(top, n) => (n > top ? n : top),
						0,
					);
					return most * 100 >= variety.length * 95;
				});
				expect(fixed).toEqual([]);
			});
			bandTest(
				"K71 · the median game has 13 kinds of event or more",
				() =>
					at(
						values((v) => Object.keys(v.kinds).length),
						0.5,
					),
				{ min: 13 },
				"holds",
			);
			around(
				"K67 · grubs: games with all of them for one team, %",
				() => share("sweep"),
				pro.grubs.sweepBp / 100,
				5,
			);
			around(
				"K67 · grubs: games with them split, %",
				() => share("split"),
				pro.grubs.splitBp / 100,
				5,
			);
			around(
				"K67 · grubs: games with none taken, %",
				() => share("none"),
				pro.grubs.noneBp / 100,
				5,
			);
		});

		it("K41 · each role's median level at minutes 5 to 30 is within 1 of the pro median (#338)", () => {
			const rows = levelRows(even);
			expect(rows.length).toBe(30);
			for (const row of rows) {
				expect(row.players).toBeGreaterThan(100);
				expect(
					gap(row.sim, row.pro),
					`${row.role} at ${row.minute}: ${row.sim} (pro ${row.pro})`,
				).toBeLessThanOrEqual(1);
			}
		});

		it("K22 · death time: P50 within 5 s of the pros, P10 and P90 within 8 s (#528)", () => {
			const pro = timelines.bands.k22;
			const times = even.flatMap((g) => g.deaths);
			expect(times.length).toBeGreaterThan(10_000);
			expect(gap(at(times, 0.5), pro.p50)).toBeLessThanOrEqual(5);
			expect(gap(at(times, 0.1), pro.p10)).toBeLessThanOrEqual(8);
			expect(gap(at(times, 0.9), pro.p90)).toBeLessThanOrEqual(8);
		});

		it("K19 · alive when taking: the side with fewer players up takes a baron, an inhibitor or a tower at most 10 % of the time (#529)", () => {
			const takes = big().flatMap((g) => g.takes);
			for (const kind of ["baron", "inhibitor", "tower"] as const) {
				const own = takes.filter((t) => t.kind === kind);
				expect(own.length, kind).toBeGreaterThan(100);
				expect(
					rate(own, (t) => t.ours < t.theirs) * 100,
					kind,
				).toBeLessThanOrEqual(10);
			}
		});

		for (const kind of ["baron", "inhibitor", "tower"] as const) {
			const pro = timelines.bands.k19[kind].moreBp / 100;
			bandTest(
				`K19 · alive when taking: a ${kind} falls to more players up than the rival's within 10 pp of the pro rate (${pro} %)`,
				() => {
					const own = big()
						.flatMap((g) => g.takes)
						.filter((t) => t.kind === kind);
					return gap(rate(own, (t) => t.ours > t.theirs) * 100, pro);
				},
				{ max: 10 },
				"holds",
			);
		}

		// The limit is the one it had on 600 games in `fight-rate.test.ts`, where
		// it passed by chance: 45 % against the pros' 34 %, and 43.5 % before
		// E25. The 4,000 games put it more than three standard errors past the
		// limit; expected to fail until #1951 (user, 22-12).
		if (pool === "real") {
			it("K19 · the 4,000 games hold more than 1,000 first inhibitors with the baron's buff", () => {
				expect(evenBuffedInhibitors(big()).count).toBeGreaterThan(1000);
			});

			bandTest(
				"K19 · a first inhibitor with the baron's buff falls five against five as often as with the pros, within 4 standard errors (squared, 4,000 games)",
				() => evenBuffedInhibitors(big()).squaredErrors,
				{ max: 16 },
				"misses",
			);
		}

		describe("K20 · conversion after a fight: the winner takes an objective in 60 s within 10 pp of the pro rate by margin (pro 39 / 58 / 81 %), growing with the margin (#530)", () => {
			const fights = even.flatMap((g) => g.fights);
			const byMargin = (i: number) => fights.filter((f) => f.margin === i + 1);
			const converted = (i: number) =>
				rate(byMargin(i), (f) => f.converted) * 100;

			it("K20 · each margin has enough fights and converts more than the one below", () => {
				timelines.bands.k20.forEach((band, i) => {
					expect(byMargin(i).length, band.margin).toBeGreaterThan(500);
				});
				expect(converted(0)).toBeLessThan(converted(1));
				expect(converted(1)).toBeLessThan(converted(2));
			});

			timelines.bands.k20.forEach((band, i) => {
				const pro = band.bp / 100;
				bandTest(
					`K20 · margin ${band.margin}: at least 10 pp under the pro rate`,
					() => converted(i),
					{ min: pro - 10 },
					"holds",
				);
				bandTest(
					`K20 · margin ${band.margin}: at most 10 pp over the pro rate`,
					() => converted(i),
					{ max: pro + 10 },
					"holds",
				);
			});
		});

		// K21 on 4,000 games (#1133): on 1,000 seeds the two rates below moved by
		// up to 5 pp from one block of seeds to the next.
		it("K21 · the 4,000 games have enough late fights", () => {
			expect(
				big()
					.flatMap((g) => g.fights)
					.filter((f) => f.late).length,
			).toBeGreaterThan(100);
		});

		bandTest(
			"K21 · closing after a late ace: the game ends within 60 s in a pro-like share of late fights (pro 62 %), over 4,000 games (#530)",
			() =>
				gap(
					rate(
						big()
							.flatMap((g) => g.fights)
							.filter((f) => f.late),
						(f) => f.closed,
					) * 100,
					timelines.bands.k21.lateFights.bp / 100,
				),
			{ max: 12 },
			"holds",
		);

		bandTest(
			"K21 · the loser has 3+ dead when the nexus falls (pro 79 %), over 4,000 games",
			() =>
				gap(
					rate(big(), (g) => g.deadAtEnd >= 3) * 100,
					timelines.bands.k21.nexus.bp / 100,
				),
			{ max: 10 },
			"holds",
		);

		// The control pool's gap (5.47 since #1396 and #1467, an expected
		// failure of #1255) holds again since E6 refit the jungle's KP and the
		// mid's kills (3.0; user, 13-12).
		// The real pool's gap, 5.14 with E24 and the data of 22-12 (#1871),
		// holds again since E25 (#540): the average pro's vision score is the
		// pros'.
		describe("K8 · role ratings", () => {
			// On the 4,000 games: the packaged pool's spread gives 5.16 on 1,000
			// and 4.3 to 5.0 on the blocks of 4,000 (user, 22-12).
			const teams = lazy(() => big().flatMap((g) => g.teams));
			const ratingMean = (role: Role) =>
				teams().reduce((sum, team) => sum + team.line[role].rating, 0) /
				teams().length;

			it.each(ROLES)(
				"K8 · the %s rating mean is 56–64 (4,000 games)",
				(role) => {
					expect(ratingMean(role)).toBeGreaterThanOrEqual(56);
					expect(ratingMean(role)).toBeLessThanOrEqual(64);
				},
			);
			bandTest(
				"K8 · role rating means are at most 5 points apart (4,000 games)",
				() => {
					const ordered = sorted(ROLES.map(ratingMean));
					return gap(ordered.at(-1) ?? 0, ordered[0] ?? 0);
				},
				{ max: 5 },
				"holds",
			);
		});

		it("K17 · vision score per 30 min: mean within 8 % of the pro one, P10–P90 inside the pro range", () => {
			const teams = even.flatMap((g) => g.teams);
			for (const role of ROLES) {
				const [mean, p10, p90] = VISION_30[role];
				const scores = teams.map((team) => team.line[role].vision);
				const got = scores.reduce((a, b) => a + b, 0) / scores.length;
				expect
					.soft(gap(got, mean) / mean, `${role} mean`)
					.toBeLessThanOrEqual(0.08);
				expect.soft(at(scores, 0.1), `${role} P10`).toBeGreaterThanOrEqual(p10);
				expect.soft(at(scores, 0.9), `${role} P90`).toBeLessThanOrEqual(p90);
			}
		});

		describe("K42 · CS per minute by role (#1174)", () => {
			const lines = even.flatMap((g) => g.teams);
			const mean = (values: readonly number[]) =>
				values.reduce((a, b) => a + b, 0) / (values.length || 1);
			const csm = (role: Role) =>
				lines.map((team) => team.line[role].csPerMinute);

			// A full minute of a role's farm is worth its pro CS per minute, so the
			// mean is anchored to the pros by construction: this only guards that
			// deaths and lane trades do not pull it away.
			// With living laners as gank victims (#1567), the real jungler farms
			// 6.7037 CS/min on 1,000 games, 4.777% below 7.04 (0.223 pp inside
			// the limit). The 4,000-game blocks give 6.70, 6.69 and 6.70.
			// Off from E17 (#1478; 5.09 % below on 1,000 games), it holds again
			// with the late fights of E18 (#1471; user, 20-12), off again since E19
			// (#1848; 5.22 % below) and on since the CS counts the time down once
			// (#1869).
			for (const role of ROLES)
				bandTest(
					`${role} mean stays within 5 % of the pro one`,
					() => {
						const pro = CS_PER_MINUTE[role][0];
						return gap(mean(csm(role)), pro) / pro;
					},
					{ max: 0.05 },
					"holds",
				);

			// What K42 really checks: the spread and the direction of each cause.
			it.each(ROLES)("%s P10 and P90 sit inside the pro range", (role) => {
				const [, p10, p90] = CS_PER_MINUTE[role];
				expect(at(csm(role), 0.1)).toBeGreaterThanOrEqual(p10);
				expect(at(csm(role), 0.9)).toBeLessThanOrEqual(p90);
			});

			it.each(["top", "mid", "bot", "support"] as const)(
				"the %s who won more trades of his lane farms more a minute than his rival",
				(role) => {
					const pairs = even.flatMap((g) => {
						const [a, b] = g.teams;
						if (!a || !b) return [];
						const diff = a.line[role].laneWins - b.line[role].laneWins;
						if (diff === 0) return [];
						return [diff > 0 ? [a, b] : [b, a]];
					});
					expect(pairs.length).toBeGreaterThan(100);
					const won = mean(pairs.map(([w]) => w?.line[role].csPerMinute ?? 0));
					const lost = mean(
						pairs.map(([, l]) => l?.line[role].csPerMinute ?? 0),
					);
					expect(won).toBeGreaterThan(lost);
				},
			);

			it.each(ROLES)("a %s who dies less farms more a minute", (role) => {
				const deaths = lines.map((t) => t.line[role].deaths);
				const middle = at(deaths, 0.5);
				const few = lines.filter((t) => t.line[role].deaths < middle);
				const many = lines.filter((t) => t.line[role].deaths > middle);
				expect(few.length).toBeGreaterThan(100);
				expect(many.length).toBeGreaterThan(100);
				expect(mean(few.map((t) => t.line[role].csPerMinute))).toBeGreaterThan(
					mean(many.map((t) => t.line[role].csPerMinute)),
				);
			});
		});

		if (pool === "real") {
			// https://github.com/nbfrodri/riftlegends/issues/357 — calibrate the play mix and game totals.
			const towers = () =>
				at(
					even.map((g) => g.towers),
					0.5,
				);

			// Estimated bands of plan 38 §4 (#1115), from the pro pace of patch 26.01.
			const pace = lazy(() => paceAggregate(even.map((g) => g.pace)));

			it("K39 · the first tower falls at the median within 2 min of the pro (estimated)", () => {
				const proFirst = timelines.pace.firstTower.p50;
				expect(
					gap(pace().firstTower.p50, proFirst),
					`measured ${pace().firstTower.p50}, pro ${proFirst}`,
				).toBeLessThanOrEqual(120);
			});

			// The sieges of #1397 lengthen it 1 to 3 s (121 on 1,000 games, 123 on
			// 4,000): expected to fail until #1484, approved by the user (12-12).
			// Since #1398 it lands on 120 on 1,000 games and 121 on 4,000: measured
			// on 4,000 (user, 12-12). It holds again with the mobility of #1548,
			// on its limit: 2.0 min in block 0, 2.1 in block 4,000 and 2.0 in
			// 8,000 (user, 14-12). E15 (#1474) takes it to 133 s (2.2 min in
			// block 0, 2.3 in the others): expected to fail until #1673 (user,
			// 16-12). E17 (#1478) leaves it at 135 s on the same 4,000 games.
			// With the pros' late fights of #1471 it holds again: 1.7, 1.8 and
			// 1.9 min in the three blocks.
			const bigPace = lazy(() => paceAggregate(big().map((g) => g.pace)));
			bandTest(
				"K40 · the winner's first inhibitor to the end takes 2 min at most at the median (estimated, 4,000 games)",
				() => bigPace().winnerInhibitorToEnd.p50,
				{ max: 120 },
				"holds",
			);

			it("K11 · every game counts its towers", () => {
				for (const g of even) {
					expect(Number.isFinite(g.towers), `towers is ${g.towers}`).toBe(true);
				}
			});

			bandTest(
				"K11 · a game has at least 8 towers at the median",
				towers,
				{ min: 8 },
				"holds",
			);
			bandTest(
				"K11 · a game has at most 15 towers at the median",
				towers,
				{ max: 15 },
				"holds",
			);

			it("K11 · a game has 3–6 dragons at the median", () => {
				const dragons = at(
					even.map((g) => g.dragons),
					0.5,
				);
				expect(dragons).toBeGreaterThanOrEqual(3);
				expect(dragons).toBeLessThanOrEqual(6);
			});

			// K35 (plan 35, #902): objective timings against the 2026 pro
			// timelines. Times are game seconds; a limit the sim misses stays
			// `test.fails`. The first dragon holds since #1197 and the baron, with
			// how many fall, since #1254.
			describe("K35 · objective timings against the pros", () => {
				const pro = timelines.bands.k35;
				const clock = (s: number) =>
					`${(s - (s % 60)) / 60}:${String(s % 60).padStart(2, "0")}`;
				const firsts = (kind: "firstDragon" | "firstBaron") =>
					big().flatMap((g) => g.objectives[kind] ?? []);
				const timing: [
					"firstDragon" | "firstBaron",
					"p10" | "p50" | "p90",
					number,
					Status,
				][] = [
					["firstDragon", "p10", 2, "holds"],
					["firstDragon", "p50", 1, "holds"],
					["firstDragon", "p90", 2, "holds"],
					["firstBaron", "p10", 2, "holds"],
					["firstBaron", "p50", 1, "holds"],
					["firstBaron", "p90", 2, "holds"],
				];
				for (const [kind, p, minutes, status] of timing) {
					const share = Number(p.slice(1)) / 100;
					bandTest(
						`K35 · ${kind === "firstDragon" ? "first dragon" : "first baron"} ${p.toUpperCase()} within ${minutes} min of the pros (pro ${clock(pro[kind][p])})`,
						() => gap(at(firsts(kind), share), pro[kind][p]) / 60,
						{ max: minutes },
						status,
					);
				}
				// A won fight turns into a baron less often than in the pros: the
				// barons per game miss until #1982 (user, 23-12). The games with two
				// or more hold on these 4,000 since #1869 (31.4 %, at least 31.1), but
				// not on 16,000 (30.8): #1982 has them too.
				bandTest(
					"K35 · barons per game within 0.15 of the pros (pro 1.40)",
					() => gap(baronsPerGame(big()).mean, proBarons.mean),
					{ max: 0.15 },
					"misses",
				);
				bandTest(
					"K35 · games with two or more barons within 5 pp of the pros (pro 36.1 %)",
					() => gap(baronsPerGame(big()).many, proBarons.many) * 100,
					{ max: 5 },
					"holds",
				);
				for (const kind of ["soul", "elder"] as const) {
					bandTest(
						`K35 · games with ${kind === "soul" ? "a soul" : "an elder"} within 8 pp of the pros (pro ${pro[kind].bp / 100} %)`,
						() =>
							gap(
								rate(big(), (g) => g.objectives[kind]) * 100,
								pro[kind].bp / 100,
							),
						{ max: 8 },
						"holds",
					);
				}
			});

			describe("K12–K13 · ultimates as a fight resource (#339)", () => {
				const probes = ultimateProbes(200);
				const mean = (values: number[]) =>
					values.reduce((sum, v) => sum + v, 0) / values.length;

				it("K12 · one ultimate ready against the same on cooldown lifts the fight chance 0–4 pp, and 0–6 pp for engage and wombo", () => {
					expect(probes.plain.length).toBeGreaterThan(1000);
					expect(probes.key.length).toBeGreaterThan(1000);
					expect(probes.plain.every((gain) => gain >= 0)).toBe(true);
					expect(mean(probes.plain)).toBeGreaterThan(0);
					expect(mean(probes.plain)).toBeLessThanOrEqual(4);
					expect(mean(probes.key)).toBeGreaterThan(mean(probes.plain));
					expect(mean(probes.key)).toBeLessThanOrEqual(6);
				});

				it("K13 · once the rival spends an ultimate, fights and pits start 3–15 pp more often", () => {
					expect(probes.fights.length).toBeGreaterThan(1000);
					for (const rise of [mean(probes.fights), mean(probes.pits)]) {
						expect(rise).toBeGreaterThanOrEqual(3);
						expect(rise).toBeLessThanOrEqual(15);
					}
				});
			});

			describe("K28–K29 · summoner spells as resources (#374)", () => {
				const mean = (values: number[]) =>
					values.reduce((sum, v) => sum + v, 0) / values.length;

				it("K28 · a gank against a laner without Flash wins 0–6 pp more than against the same laner with it (estimated)", () => {
					const gains = flashProbes(200);
					expect(gains.length).toBeGreaterThan(1000);
					expect(gains.every((gain) => gain >= 0)).toBe(true);
					expect(mean(gains)).toBeGreaterThan(0);
					expect(mean(gains)).toBeLessThanOrEqual(6);
				});

				// Estimated until the pro reference of decision 5 (V5 data casts):
				// pros flash about 3 times and cast their ultimate about 7 times
				// every 30 minutes.
				it("K29 · per player and 30 min, every role flashes 1.5–5 times and casts its ultimate 3–12 times at the median (estimated)", () => {
					const uses = usesPer30(200);
					for (const role of ROLES) {
						const flash = at(uses[role].flash, 0.5);
						const ult = at(uses[role].ult, 0.5);
						expect(flash, `${role} flash`).toBeGreaterThanOrEqual(1.5);
						expect(flash, `${role} flash`).toBeLessThanOrEqual(5);
						expect(ult, `${role} ultimate`).toBeGreaterThanOrEqual(3);
						expect(ult, `${role} ultimate`).toBeLessThanOrEqual(12);
					}
				});
			});
		}

		// Total gold, as the pros' frame at 20:00 (80 of 791 games, 10.1 %).
		describe("K4 · 3,000 gold behind at minute 20", () => {
			const behind = even.filter(
				(g) => gap(g.goldAt20.blue, g.goldAt20.red) >= 3000,
			);
			const comebacks = () =>
				rate(
					behind,
					(g) => g.goldAt20.blue < g.goldAt20.red === (g.winner === "blue"),
				) * 100;

			it("K4 · more than 100 games trail, and a team wins at least 7 %", () => {
				expect(behind.length).toBeGreaterThan(100);
				expect(comebacks()).toBeGreaterThanOrEqual(COMEBACKS.min);
			});
			bandTest(
				"K4 · a team wins at most 15 %",
				comebacks,
				{ max: COMEBACKS.max },
				"holds",
			);
		});

		// What a lead of minute 20 becomes (#1926), on the pool whose teams differ
		// in level as the pros' do; bands fixed before the change was measured.
		if (pool === "real") {
			describe("K74 · from 3,000 to 5,000 gold ahead at minute 20 (4,000 games)", () => {
				const lead = lazy(() => snowball(big()));
				const { win, added } = SNOWBALL;

				it("K74 · more than 500 games have such a lead", () => {
					expect(lead().leads).toBeGreaterThan(500);
				}, 600_000);
				bandTest(
					"K74 · the team ahead wins at least 78.0 % (pro 83.5 %)",
					() => lead().win,
					{ min: win.min },
					"holds",
				);
				bandTest(
					"K74 · the team ahead wins at most 88.9 % (pro 83.5 %)",
					() => lead().win,
					{ max: win.max },
					"holds",
				);
				bandTest(
					"K74 · the lead grows by at least 1,224 gold by minute 25 (pro 1,642)",
					() => lead().added,
					{ min: added.min },
					"holds",
				);
				bandTest(
					"K74 · the lead grows by at most 2,060 gold by minute 25 (pro 1,642)",
					() => lead().added,
					{ max: added.max },
					"holds",
				);
			});
		}

		describe("K6 · kills and participation by role", () => {
			const withKills = (games: typeof even) =>
				games.flatMap((g) => g.teams).filter((t) => t.kills > 0);
			const teams = withKills(even);
			// The top's participation P10 sits on its limit, a step of 1/11 of a
			// team's kills: on 1,000 games the seeds decided it (#905), so it is
			// measured on the 4,000, approved by the user (08-12). The jungle's
			// kill share P10 too since #1197: on 1,000 games of the packaged pool
			// it lands on a step of 1/13 (7.69 against 7.5) and on the 4,000 it
			// gives 6.7 to 7.1; approved by the user (10-12).
			const bigTeams = lazy(() => withKills(big()));
			const percent = (values: number[]) => {
				const list = sorted(values);
				const mean = list.reduce((a, b) => a + b, 0) / list.length;
				return [mean, at(list, 0.1), at(list, 0.9)] as const;
			};
			const share = (role: Role, assists: boolean, sample = teams) =>
				percent(
					sample.map(
						(t) =>
							((t.line[role].kills + (assists ? t.line[role].assists : 0)) /
								t.kills) *
							100,
					),
				);
			const STATS = [
				["mean", 0],
				["P10", 1],
				["P90", 2],
			] as const;
			// The control pool's top is judged against the pro carry tops (#1255,
			// #1811): a carry top scores 23.8 % of the kills, not the 18.3 % of
			// the whole role.
			const pros = proShares(pool);
			for (const role of ROLES) {
				// Edges are 1/16 steps of a team's kills; 6.5 admits one step over 6 (#401).
				// The jungle edge is 7.5 (6.5 before #528): with players down more kills fit in a game
				// (#528), which lifts the floor of its P10 a step (pro P10 is 0).
				const kinds = [
					[
						"kill share",
						false,
						pros.killShare,
						3.5,
						role === "jungle" ? 7.5 : 6.5,
					],
					["participation", true, pros.participation, 6, 9],
				] as const;
				for (const [kind, assists, pro, mean, edge] of kinds) {
					for (const [stat, i] of STATS) {
						const limit = i === 0 ? mean : edge;
						const name = `${role} ${kind} ${stat}`;
						// The mid's kill share P90 in the control pool and the top's P10
						// in the real-champions one land on a step since #1227 (6.99 and
						// 6.67 on 1,000 games): measured on 4,000, approved by the user
						// (10-12). The mid's holds there since #1395 to #1467.
						const midP90 =
							pool === "control" &&
							role === "mid" &&
							!assists &&
							stat === "P90";
						// The jungle's kill share P90 in the control pool lands on a step
						// since #1397 (7.57 on 1,000 games, 6.86 on 4,000): measured on
						// 4,000, approved by the user (12-12).
						const jungleP90 =
							pool === "control" &&
							role === "jungle" &&
							!assists &&
							stat === "P90";
						// The top's kill share P90 in the control pool too since E18
						// (#1471): 7.15 on 1,000 games, 4.3 on 4,000, against the whole
						// role; measured on 4,000, approved by the user (20-12, #1825).
						const topP90 =
							pool === "control" &&
							role === "top" &&
							!assists &&
							stat === "P90";
						// The jungle's in the real-champions pool lands on a step since
						// E24: 7.86 on 1,000 games; 7.1, 7.1 and 7.6 on the three blocks
						// of 4,000, as in E23. Measured on 4,000 (user, 22-12).
						const jungleRealP90 =
							pool === "real-champions" &&
							role === "jungle" &&
							!assists &&
							stat === "P90";
						const large =
							(stat === "P10" &&
								(role === "top" ? assists : role === "jungle" && !assists)) ||
							midP90 ||
							jungleP90 ||
							topP90 ||
							jungleRealP90 ||
							(pool === "real-champions" &&
								role === "top" &&
								!assists &&
								stat === "P10");
						bandTest(
							`${name} is within ${limit} pp of the pros${large ? " (4,000 games)" : ""}`,
							() =>
								gap(
									share(role, assists, large ? bigTeams() : teams)[i],
									pro[role][i],
								),
							{ max: limit },
							// The control mid's kill share P90 (an expected failure of
							// #1402 since #1399) holds again since E6. Its jungle's mean,
							// off from E6, holds again with the gank trades of #1535
							// (user, 14-12).
							"holds",
						);
					}
				}
			}

			// Deaths by role against the pros' mean (#410), with the limit of the
			// kill share. Fight and gank victims by role close it for top, jungle
			// and mid (#1227).
			const dyingOf = (games: typeof even) =>
				games
					.flatMap((g) => g.teams)
					.map(({ line }) => ({
						line,
						deaths: ROLES.reduce((n, r) => n + line[r].deaths, 0),
					}))
					.filter((t) => t.deaths > 0);
			const dying = dyingOf(even);
			const bigDying = lazy(() => dyingOf(big()));
			for (const role of ROLES) {
				// The control mid lands on its edge since E18 (#1471): 3.60 pp on
				// 1,000 games, 3.0 on 4,000; measured on 4,000, approved by the
				// user (20-12, #1825). The control support too since #1869: 3.52 on
				// 1,000 games, 3.2 on 4,000 (user, 23-12).
				const large =
					pool === "control" && (role === "mid" || role === "support");
				bandTest(
					`${role} death share mean is within 3.5 pp of the pros (${DEATH_SHARE[role]} %)${large ? " (4,000 games)" : ""}`,
					() =>
						gap(
							percent(
								(large ? bigDying() : dying).map(
									(t) => (t.line[role].deaths / t.deaths) * 100,
								),
							)[0],
							DEATH_SHARE[role],
						),
					{ max: 3.5 },
					"holds",
				);
			}

			it("a kill has 2.0–2.6 assists on average", () => {
				const assists = teams.reduce(
					(sum, t) => sum + ROLES.reduce((n, r) => n + t.line[r].assists, 0),
					0,
				);
				const kills = teams.reduce((sum, t) => sum + t.kills, 0);
				expect(assists / kills).toBeGreaterThanOrEqual(2);
				expect(assists / kills).toBeLessThanOrEqual(2.6);
			});
		});

		describe("K7 · gold and damage by role", () => {
			const teams = even.flatMap((g) => g.teams);
			const stat = (
				role: Role,
				key: "goldShare" | "damageShare",
				from = teams,
			) => {
				const list = sorted(from.map((t) => t.line[role][key]));
				const mean = list.reduce((a, b) => a + b, 0) / list.length;
				return [mean, at(list, 0.1), at(list, 0.9)] as const;
			};

			it.each(ROLES)("%s gold share is within 1.5 pp of the pros", (role) => {
				// The packaged top's P90 lands on its edge since #1869: 2.02 pp on
				// 1,000 games, 1.97 on 4,000; measured on 4,000 (user, 23-12).
				const large = pool === "packaged" && role === "top";
				const got = stat(
					role,
					"goldShare",
					large ? big().flatMap((g) => g.teams) : teams,
				);
				expect(gap(got[0], GOLD_SHARE[role][0])).toBeLessThanOrEqual(1.5);
				expect(gap(got[1], GOLD_SHARE[role][1])).toBeLessThanOrEqual(2);
				expect(gap(got[2], GOLD_SHARE[role][2])).toBeLessThanOrEqual(2);
			});

			it.each(ROLES)("%s damage share is within 2 pp of the pros", (role) => {
				const got = stat(role, "damageShare");
				expect(gap(got[0], DAMAGE_SHARE[role][0])).toBeLessThanOrEqual(2);
			});

			it("the support earns 13–15 % of the gold and less than the ADC", () => {
				const support = stat("support", "goldShare")[0];
				expect(support).toBeGreaterThanOrEqual(13);
				expect(support).toBeLessThanOrEqual(15);
				expect(
					teams.every((t) => t.line.support.goldShare < t.line.bot.goldShare),
				).toBe(true);
			});
		});

		describe("K6–K7 · kills and damage by champion kind (#326)", () => {
			const linesOf = (games: typeof even) =>
				games.flatMap((g) =>
					g.teams.flatMap((t) =>
						ROLES.map((role) => ({
							role,
							seconds: g.pace.end,
							kind: t.kinds[role],
							kills: t.kills,
							killShare:
								t.kills > 0 ? (t.line[role].kills / t.kills) * 100 : null,
							damageShare: t.line[role].damageShare,
						})),
					),
				);
			const lines = linesOf(even);
			const bigLines = lazy(() => linesOf(big()));
			const mean = (values: readonly number[]) =>
				values.reduce((a, b) => a + b, 0) / values.length;
			// Only the pools with real champions have the pro kinds; a cell needs
			// 100 pro lines and 100 sampled ones (see MIN_LINES). Teams without
			// kills have no kill share, so the kill band counts only the rows its
			// mean uses.
			if (pool === "real" || pool === "real-champions")
				for (const role of ROLES)
					for (const kind of CHAMPION_KINDS) {
						const pro = PRO_BY_KIND[role][kind];
						if (pro.lines < 100) continue;
						const ownOf = (from: typeof lines) =>
							from.filter((l) => l.role === role && l.kind === kind);
						const sharesOf = (from: typeof lines) =>
							ownOf(from).flatMap((l) =>
								l.killShare === null ? [] : [l.killShare],
							);
						const own = ownOf(lines);
						const shares = sharesOf(lines);
						// The engage jungle (since #1397: 3.55 pp on 1,000 games, 2.49
						// on 4,000) and the mid tank (since #1398: 3.61 and 2.04) of
						// the real-champions pool land on a step: measured on 4,000,
						// approved by the user (12-12).
						// The real pool's mid tank too since #1548 (3.59 pp on 1,000
						// games): measured on 4,000, approved by the user (14-12).
						// The real-champions jungle assassin too since E18 (#1471):
						// 3.65 pp on 1,000 games, 3.2 on 4,000; measured on 4,000,
						// approved by the user (20-12, #1825).
						const largeKind =
							(pool === "real-champions" &&
								role === "jungle" &&
								(kind === "engage" || kind === "assassin")) ||
							(role === "mid" && kind === "tank");
						// The jungle assassin of the real-champions pool, off from #1396
						// and #1467 (3.54 pp), holds again with the mobility of #1548:
						// 3.33 pp in block 0, 3.13 in 4,000 and 3.33 in 8,000 (user,
						// 14-12).
						// The real pool's mid tank, off from E6 (4.38 pp), holds again
						// with the gank trades of #1535 (user, 14-12).
						if (shares.length >= 100)
							bandTest(
								`${role} ${kind} kill share is within 3.5 pp of the pros (${pro.kill / 100} %)${largeKind ? " (4,000 games)" : ""}`,
								() =>
									gap(
										mean(largeKind ? sharesOf(bigLines()) : shares),
										pro.kill / 100,
									),
								{ max: 3.5 },
								"holds",
							);
						if (own.length < 100) continue;
						bandTest(
							`${role} ${kind} damage share is within 2 pp of the pros (${pro.damage / 100} %)`,
							() => gap(mean(own.map((l) => l.damageShare)), pro.damage / 100),
							{ max: 2 },
							"holds",
						);
					}

			for (const role of ROLES)
				bandTest(
					`${role} damage share moves from games under 28 min to 34+ within 1.5 pp of the pros (${DAMAGE_BY_LENGTH[role]} pp)`,
					() => {
						const own = lines.filter((l) => l.role === role);
						const of = (keep: (s: number) => boolean) =>
							mean(
								own.filter((l) => keep(l.seconds)).map((l) => l.damageShare),
							);
						return gap(
							of((s) => s >= 34 * 60) - of((s) => s < 28 * 60),
							DAMAGE_BY_LENGTH[role],
						);
					},
					{ max: 1.5 },
					"holds",
				);

			it("on average the support scores less and deals less damage than the ADC", () => {
				const of = (role: Role) => lines.filter((l) => l.role === role);
				const support = of("support");
				const bot = of("bot");
				expect(mean(support.map((l) => l.damageShare))).toBeLessThan(
					mean(bot.map((l) => l.damageShare)),
				);
				const kills = (own: typeof lines) =>
					mean(own.flatMap((l) => (l.killShare === null ? [] : [l.killShare])));
				expect(kills(support)).toBeLessThan(kills(bot));
			});
		});

		// K47 (#1132): damage to champions per minute of each role against the
		// pro lines, median within 5 % and P10 and P90 within 10 %. Like the
		// bands by kind, only the pools with real champions: the pro shares are
		// those of their kinds, and the other pools draft fictional champions
		// (every one a carry in the control pool).
		describe.runIf(pool === "real" || pool === "real-champions")(
			"K47 · damage per minute by role",
			() => {
				const dpm = (role: Role, games: readonly Game[] = even) =>
					games.flatMap((g) => g.teams.map((t) => t.line[role].dpm));
				const QUANTILES = [
					["P10", 0.1, 10],
					["median", 0.5, 5],
					["P90", 0.9, 10],
				] as const;
				for (const role of ROLES)
					QUANTILES.forEach(([name, share, limit], i) => {
						const pro = PRO_DPM[role][i] as number;
						// The top's P10 in the real pool lands on its edge since #1227
						// (10.1 % on 1,000 games): measured on 4,000, approved by the
						// user (10-12). It gave 10.8 % there after #1227 (#1403); it
						// holds since #1395 to #1467.
						// With the gank trades of #1535 the jungle's P10 of the
						// real-champions pool lands on its edge too (10.006 % on 1,000
						// games; 8.5 to 9.3 % on 4,000): measured on 4,000 like the
						// top's, approved by the user (14-12).
						// With the gold weights of #1926 the top's median of the
						// real-champions pool lands on its edge (5.02 % on 1,000
						// games; 3.2 to 4.4 % on 4,000): measured on 4,000 too,
						// approved by the user (23-12).
						const large =
							(pool === "real" && role === "top" && name === "P10") ||
							(pool === "real-champions" &&
								((role === "jungle" && name === "P10") ||
									(role === "top" && name === "median")));
						bandTest(
							`${role} ${name} damage per minute is within ${limit} % of the pros (${pro})${large ? " (4,000 games)" : ""}`,
							() =>
								(gap(at(dpm(role, large ? big() : even), share), pro) / pro) *
								100,
							{ max: limit },
							// The support's median in the real pool, off from E17 (#1478;
							// 6.0 % on 1,000 games), holds again with the late fights of
							// E18 (#1471; user, 20-12).
							"holds",
						);
					});
			},
		);

		describe("K16 · gold lead at the end of the game", () => {
			// On 4,000 games, since the P10 and P90 of ~260 games moved by ±1 game.
			const lead = (g: Game) =>
				g.finalGold[g.winner] -
				g.finalGold[g.winner === "blue" ? "red" : "blue"];
			const long = lazy(() =>
				big().filter((g) => g.minutes >= 30 && g.minutes <= 34),
			);
			const leads = lazy(() => big().map(lead));
			const longLeads = lazy(() => long().map(lead));

			it("the total gold at 30–34 min is within 10 % of the pros", () => {
				const total = at(
					long().map((g) => g.finalGold.blue + g.finalGold.red),
					0.5,
				);
				expect(long().length).toBeGreaterThan(200);
				expect(total).toBeGreaterThanOrEqual(PRO_GOLD.total[1] * 0.9);
				expect(total).toBeLessThanOrEqual(PRO_GOLD.total[1] * 1.1);
			});

			it("the winner's median lead at 30–34 min is 7,500–13,000", () => {
				const median = at(longLeads(), 0.5);
				expect(median).toBeGreaterThanOrEqual(7500);
				expect(median).toBeLessThanOrEqual(13_000);
			});

			// The P90 sits on its limit in the pools with real champions and the
			// 4,000 games flipped its verdict with every change (#1227, #1397,
			// #1548), so it is read on 12,000: the 4,000 and seeds 4,000 to
			// 11,999 in parts, each a test of its own (user, 15-12). With #1548:
			// control 19,425, packaged 19,543, real-champions 19,789 and real
			// 19,823 (by blocks of 4,000, 20,207 / 19,617 / 19,640 and 20,095 /
			// 19,985 / 19,455 in the last two).
			const more = leadSample(pool, 4000, 12_000, 500);
			it.each(more.parts)(
				"K16 · plays seeds $from to $to for the P90 lead",
				({ from, to, games }) => {
					expect(games()).toHaveLength(to - from);
				},
				60_000,
			);
			bandTest(
				"the winner's P90 lead stays under 20,000 (12,000 games)",
				() =>
					at(
						[
							...longLeads(),
							...more
								.games()
								.filter((g) => g.minutes >= 30 && g.minutes <= 34)
								.map((g) => g.lead),
						],
						0.9,
					),
				{ max: 20_000 },
				"holds",
			);
			bandTest(
				"the winner's P10 lead is at least +2,000",
				() => at(longLeads(), 0.1),
				{ min: 2000 },
				"holds",
			);

			bandTest(
				"at most 5 % of the winners end behind in gold",
				() => rate(leads(), (lead) => lead < 0),
				{ max: 0.05 },
				"holds",
			);
		});

		// Plan 35 (#911): every type spreads the same points over its contests, so
		// no soul may win more than the others. Equal teams and at least 600 souls
		// of each type: the 4,000 shared games and 6,000 more, in parts of 1,000.
		if (pool === "control") {
			describe("K36 · balance between the types of soul (#911)", () => {
				const parts = Array.from({ length: 6 }, (_, i) => {
					const from = 4000 + i * 1000;
					const souls = lazy(() =>
						sample(1000, 0, pool, from).flatMap((g) => g.soul ?? []),
					);
					return { from, souls };
				});

				it.each(parts)(
					"K36 · plays 1,000 games from seed $from",
					({ souls }) => {
						expect(souls().length).toBeGreaterThan(0);
					},
					120_000,
				);

				it("K36 · with each type of soul a team wins within 6 pp of the mean of the six (10,000 games)", () => {
					const rates = soulRates([
						...big().flatMap((g) => g.soul ?? []),
						...parts.flatMap(({ souls }) => souls()),
					]);
					const mean = rates.reduce((sum, { rate }) => sum + rate, 0) / 6;
					for (const { drake, count, rate } of rates) {
						expect(count, drake).toBeGreaterThanOrEqual(600);
						expect(
							gap(rate, mean),
							`${drake}: ${rate.toFixed(1)} %, mean ${mean.toFixed(1)} %`,
						).toBeLessThanOrEqual(6);
					}
				});
			});
		}

		it("K1 · the boosted side (+10 up to 100) wins 60–75 %", () => {
			const favourite = rate(sample(600, 10, pool), (g) => g.winner === "blue");
			expect(favourite).toBeGreaterThanOrEqual(0.6);
			expect(favourite).toBeLessThanOrEqual(0.75);
		});
	},
	60_000,
);
