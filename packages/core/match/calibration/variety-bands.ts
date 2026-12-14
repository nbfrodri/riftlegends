import { MATCH_EVENTS, ROLES } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";
import { at, f, mean, rate, within } from "./band-math";
import type { BandRow, Game } from "./bands";
import { championRatios, K73_BANDS } from "./champion-deaths";

// K62–K73 of `calibration.test.ts` (plan 45, #1395 to #1400, #1535, #1548) as report rows
// (#1373): each value within its tolerance of the pro one. Gank kills, plates
// dives, invades and roam kills only on the real pool, as in the tests; since E3 (#1397) K66
// judges the plates per game and keeps the E1 guard on those before 15:00.

type Variety = Game["variety"];

/** K73's rows (#1548): each ratio within the pros' 95 % interval. */
function k73Rows(games: readonly Game[]): BandRow[] {
	const ratios = championRatios(games.map((g) => g.championDeaths));
	return (["gank", "dive", "fight"] as const).map((ratio) => {
		const limits = K73_BANDS[ratio];
		return {
			band: `K73 ${ratio} deaths per pick, ${ratio === "fight" ? "melee over ranged support" : "mobile over immobile laner"}`,
			measured: f(ratios[ratio], 2),
			limit: `${f(limits.min, 2)}–${f(limits.max, 2)}`,
			holds: within(ratios[ratio], limits),
		};
	});
}

/**
 * A row for a value that must sit within `tolerance` of the pro `centre`,
 * judged as the tests do: at least `centre - tolerance`, at most `centre + tolerance`.
 */
const around = (
	band: string,
	value: number,
	centre: number,
	tolerance: number,
): BandRow => ({
	band: `${band} (pro ${f(centre, 2)})`,
	measured: f(value, 2),
	limit: `pro within ${f(tolerance, 2)}`,
	holds: within(value, { min: centre - tolerance, max: centre + tolerance }),
});

/** Mean, P10 and P90 rows of one count of the games. */
function spreadRows(
	name: string,
	values: readonly number[],
	pro: { per100: number; p10: number; p90: number },
	tolerances: readonly [number, number | null, number],
): BandRow[] {
	const [meanTolerance, p10Tolerance, p90Tolerance] = tolerances;
	return [
		around(`${name}, mean`, mean(values), pro.per100 / 100, meanTolerance),
		...(p10Tolerance === null
			? []
			: [around(`${name}, P10`, at(values, 0.1), pro.p10, p10Tolerance)]),
		around(`${name}, P90`, at(values, 0.9), pro.p90, p90Tolerance),
	];
}

/**
 * Kinds K71 does not judge: the nexus, the herald and the grubs (D4, user
 * 13-12), and the lanes, 12 a game by design and skipped only when nobody of
 * one is up (user, 14-12, #1535).
 */
const FIXED_KINDS = new Set<string>(["nexus", "herald", "grub", "lane"]);

/**
 * K71 (after E6): the share of games with the most common count of each kind
 * stays under 95 %, and the median game has 13 kinds or more.
 */
function kindRows(variety: readonly Variety[]): BandRow[] {
	const shares = MATCH_EVENTS.filter((kind) => !FIXED_KINDS.has(kind)).map(
		(kind) => {
			const counts = new Map<number, number>();
			for (const v of variety) {
				const n = v.kinds[kind] ?? 0;
				counts.set(n, (counts.get(n) ?? 0) + 1);
			}
			const most = [...counts.values()].reduce((a, b) => (b > a ? b : a), 0);
			return { kind, share: (most * 100) / variety.length };
		},
	);
	const top = shares.reduce((a, b) => (b.share > a.share ? b : a));
	const median = at(
		variety.map((v) => Object.keys(v.kinds).length),
		0.5,
	);
	return [
		{
			band: `K71 games with the most common count of a kind (${top.kind}), %`,
			measured: f(top.share, 1),
			limit: "under 95",
			holds: top.share < 95,
		},
		{
			band: "K71 kinds of event in the median game",
			measured: f(median, 0),
			limit: "at least 13",
			holds: median >= 13,
		},
	];
}

/** The K62–K71 rows of a pool's games (#1373). */
export function varietyBandRows(
	pool: string,
	games: readonly Game[],
): BandRow[] {
	const pro = timelines.variety;
	const variety = games.map((g) => g.variety);
	const values = (value: (v: Variety) => number) => variety.map(value);
	const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
	const hunted = variety.flatMap((v) => v.hunted);
	const hunts = Object.values(pro.single.from14Roles).reduce(
		(a, b) => a + b,
		0,
	);
	const before15 =
		pro.plates.spans.slice(0, 3).reduce((sum, s) => sum + s.plates100, 0) / 100;
	const ganks = pro.ganks.per100 / 100;
	const grubs = [
		["all of them for one team", "sweep", pro.grubs.sweepBp],
		["them split", "split", pro.grubs.splitBp],
		["none taken", "none", pro.grubs.noneBp],
	] as const;
	return [
		...spreadRows(
			"K62 moments of kills before 14:00",
			values((v) => v.momentsBefore14),
			pro.moments.before14,
			[0.75, 1, 1],
		),
		...spreadRows(
			"K62 moments of kills in the game",
			values((v) => v.moments),
			pro.moments.all,
			[2, 2, 2],
		),
		...spreadRows(
			"K63 single deaths before 14:00",
			values((v) => v.singleBefore14),
			pro.single.before14,
			[0.6, null, 1],
		),
		...spreadRows(
			"K63 single deaths from 14:00",
			values((v) => v.singleFrom14),
			pro.single.from14,
			[0.8, null, 1],
		),
		...ROLES.map((role) =>
			around(
				`K64 ${role} share of the hunts' victims, %`,
				rate(hunted, (victim) => victim === role) * 100,
				(pro.single.from14Roles[role] * 100) / hunts,
				4,
			),
		),
		...(pool === "real"
			? [
					around(
						"K65 gank kills per game, mean",
						mean(values((v) => v.gankKills)),
						ganks,
						ganks * 0.15,
					),
					around(
						"K66 plates before 15:00 per game, mean",
						mean(
							values((v) => v.plates.slice(0, 3).reduce((a, b) => a + b, 0)),
						),
						before15,
						5,
					),
					around(
						"K68 dive kills per game, mean",
						mean(values((v) => v.diveKills)),
						pro.dives.kills.per100 / 100,
						(pro.dives.kills.per100 / 100) * 0.15,
					),
					around(
						"K68 dive success, %",
						(sum(values((v) => v.diveKills)) * 100) /
							sum(values((v) => v.diveKills + v.diverDeaths)),
						pro.dives.successBp / 100,
						8,
					),
					around(
						"K69 games with a death before 2:00 (level 1), %",
						rate(variety, (v) => v.deathsBefore2 > 0) * 100,
						pro.invades.level1.bp / 100,
						2,
					),
					around(
						"K69 kills in the victim's own jungle before 14:00 per game, mean",
						mean(values((v) => v.ownJungleKills)),
						pro.invades.kills.per100 / 100,
						(pro.invades.kills.per100 / 100) * 0.15,
					),
					around(
						"K72 gank kills alone in their moment, %",
						(sum(values((v) => v.loneGankKills)) * 100) /
							sum(values((v) => v.proGankKills)),
						pro.loneGanks.bp / 100,
						10,
					),
					...k73Rows(games),
					around(
						"K70 roam kills before 14:00 per game, mean",
						mean(values((v) => v.roamKills)),
						pro.roams.per100 / 100,
						(pro.roams.per100 / 100) * 0.15,
					),
					...spreadRows(
						"K66 plates per game",
						values((v) => v.plates.reduce((a, b) => a + b, 0)),
						pro.plates.perGame,
						[5, 6, 6],
					),
				]
			: []),
		...kindRows(variety),
		...grubs.map(([name, kind, bp]) =>
			around(
				`K67 grubs: games with ${name}, %`,
				rate(variety, (v) => v.grubs === kind) * 100,
				bp / 100,
				5,
			),
		),
	];
}
