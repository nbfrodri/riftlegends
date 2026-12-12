import { ROLES } from "@rift-legends/contracts";
import { at, between, f, fs, gap, mean, near, spread } from "./band-math";
import type { BandRow, Game } from "./bands";
import {
	CS_PER_MINUTE,
	DAMAGE_SHARE,
	DEATH_SHARE,
	GOLD_SHARE,
	VISION_30,
} from "./pro-bands";

// The role bands of `calibration.test.ts` that only the tests judged before
// #1373: same measures and limits, one row per band.

type Team = Game["teams"][number];

/** K6 deaths by role against the pros' mean (#410). */
function deathRows(teams: readonly Team[]): BandRow[] {
	const dying = teams
		.map(({ line }) => ({
			line,
			deaths: ROLES.reduce((n, r) => n + line[r].deaths, 0),
		}))
		.filter((t) => t.deaths > 0);
	return ROLES.map((role) =>
		near(
			`K6 ${role} death share mean, % (pro ${DEATH_SHARE[role]})`,
			spread(dying.map((t) => (t.line[role].deaths / t.deaths) * 100))[0],
			DEATH_SHARE[role],
			"pro within 3.5 pp",
			3.5,
		),
	);
}

/** K7 gold and damage shares by role, and the support's gold. */
function shareRows(teams: readonly Team[]): BandRow[] {
	const rows = ROLES.flatMap((role): BandRow[] => {
		const pro = GOLD_SHARE[role];
		const got = spread(teams.map((t) => t.line[role].goldShare));
		const gaps = got.map((value, i) => gap(value, pro[i] ?? 0));
		return [
			{
				band: `K7 ${role} gold share (mean, P10, P90), % (pro ${fs(pro, 2)})`,
				measured: fs(got),
				limit: "mean within 1.5 pp of the pro, P10 and P90 within 2",
				holds: gaps.every((g, i) => g <= (i === 0 ? 1.5 : 2)),
			},
			near(
				`K7 ${role} damage share mean, % (pro ${DAMAGE_SHARE[role][0]})`,
				spread(teams.map((t) => t.line[role].damageShare))[0],
				DAMAGE_SHARE[role][0],
				"pro within 2 pp",
				2,
			),
		];
	});
	const below = teams.every(
		(t) => t.line.support.goldShare < t.line.bot.goldShare,
	);
	return [
		...rows,
		between(
			"K7 support gold share mean, %",
			spread(teams.map((t) => t.line.support.goldShare))[0],
			13,
			15,
		),
		{
			band: "K7 support with less gold than the ADC in every team",
			measured: below ? "every team" : "not every team",
			limit: "every team",
			holds: below,
		},
	];
}

/** K8 rating means by role and their spread. */
function ratingRows(teams: readonly Team[]): BandRow[] {
	const means = ROLES.map((role) =>
		mean(teams.map((t) => t.line[role].rating)),
	);
	const ordered = [...means].sort((a, b) => a - b);
	const spreadOf = (ordered.at(-1) ?? 0) - (ordered[0] ?? 0);
	return [
		...ROLES.map((role, i) =>
			between(`K8 ${role} mean rating`, means[i] ?? 0, 56, 64, 2),
		),
		{
			band: "K8 role rating spread",
			measured: f(spreadOf, 2),
			limit: "at most 5",
			holds: spreadOf <= 5,
		},
	];
}

/** K17 vision score per 30 minutes by role. */
function visionRows(teams: readonly Team[]): BandRow[] {
	return ROLES.map((role) => {
		const [pro, p10, p90] = VISION_30[role];
		const scores = teams.map((t) => t.line[role].vision);
		const got = [mean(scores), at(scores, 0.1), at(scores, 0.9)] as const;
		return {
			band: `K17 ${role} vision per 30 min (mean, P10, P90; pro ${pro})`,
			measured: fs(got),
			limit: `mean within 8 %, ${p10} to ${p90}`,
			holds: gap(got[0], pro) / pro <= 0.08 && got[1] >= p10 && got[2] <= p90,
		};
	});
}

/** K42 causes: winning the lane and dying less both mean more farm. */
function farmRows(games: readonly Game[]): BandRow[] {
	const teams = games.flatMap((g) => g.teams);
	const csm = (list: readonly Team[], role: (typeof ROLES)[number]) =>
		mean(list.map((t) => t.line[role].csPerMinute));
	const lanes = (["top", "mid", "bot", "support"] as const).map((role) => {
		const pairs = games.flatMap((g) => {
			const [a, b] = g.teams;
			if (!a || !b || a.line[role].laneWins === b.line[role].laneWins)
				return [];
			return [a.line[role].laneWins > b.line[role].laneWins ? [a, b] : [b, a]];
		});
		const won = csm(
			pairs.flatMap(([w]) => (w ? [w] : [])),
			role,
		);
		const lost = csm(
			pairs.flatMap(([, l]) => (l ? [l] : [])),
			role,
		);
		return {
			band: `K42 ${role} CS per minute, lane winner / loser (pro ${CS_PER_MINUTE[role][0]})`,
			measured: fs([won, lost], 2),
			limit: "the winner farms more",
			holds: won > lost,
		};
	});
	const deaths = ROLES.map((role) => {
		const middle = at(
			teams.map((t) => t.line[role].deaths),
			0.5,
		);
		const few = csm(
			teams.filter((t) => t.line[role].deaths < middle),
			role,
		);
		const many = csm(
			teams.filter((t) => t.line[role].deaths > middle),
			role,
		);
		return {
			band: `K42 ${role} CS per minute, under / over the median deaths`,
			measured: fs([few, many], 2),
			limit: "dying less farms more",
			holds: few > many,
		};
	});
	return [...lanes, ...deaths];
}

/** The role bands of the pool tests that `bandRows` does not measure (#1373). */
export function roleBandRows(games: readonly Game[]): BandRow[] {
	const teams = games.flatMap((g) => g.teams);
	return [
		...deathRows(teams),
		...shareRows(teams),
		...ratingRows(teams),
		...visionRows(teams),
		...farmRows(games),
	];
}
