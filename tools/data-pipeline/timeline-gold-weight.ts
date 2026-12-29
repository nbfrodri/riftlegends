import type { RealProGold } from "@rift-legends/contracts/real-pro-gold";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { type Case, logit } from "./logit.ts";
import { leadOf } from "./timeline-baron-gold.ts";
import { fightsOf, fightWinner } from "./timeline-stats.ts";
import type { GameDigest, Team, TimelineGame } from "./timelines.ts";

// How much the pros' gold weighs in a fight, a siege and an objective by the
// clock (#1301), as #1926 measured it from 15:00 on: how the log odds of blue
// taking it grow with each 1 % it is ahead at the last five-minute mark, net of
// how good both teams are.

/** Gold is first counted at 5:00: nothing before has a mark to read. */
const firstMark = 5 * 60;
const spans = {
	until15: [firstMark, 15 * 60],
	until20: [15 * 60, 20 * 60],
	/** What #1926 measured, and `goldLeadPoints` has. */
	from15: [15 * 60, Number.POSITIVE_INFINITY],
} as const;
type Contest = "fight" | "siege" | "objective";
type Take = readonly [second: number, team: Team];

/** Who took each fight of two or more deaths, plate or tower, and dragon, grub or baron. */
function takesOf(game: GameDigest): Record<Contest, readonly Take[]> {
	const objectives = (...kinds: string[]) =>
		game.objectives
			.filter(([, kind]) => kinds.includes(kind))
			.map(([second, , team]): Take => [second, team]);
	return {
		fight: fightsOf(game.kills.map(([second, victim]) => [second, victim]))
			.filter((deaths) => deaths.length >= 2)
			.flatMap((deaths): Take[] => {
				const winner = fightWinner(deaths);
				return winner ? [[deaths[0]?.[0] ?? 0, winner]] : [];
			}),
		siege: [
			...objectives("tower"),
			...game.plates.map(([, team, second]): Take => [second, team]),
		],
		objective: [...objectives("dragon", "baron"), ...game.grubs],
	};
}

interface Match {
	readonly game: GameDigest;
	readonly league: string;
	readonly series: string;
	readonly teams: readonly [blue: string, red: string];
}

/** The games with both teams known, from the league snapshots. */
function matchesOf(
	games: readonly TimelineGame[],
	snapshots: readonly RealSnapshot[],
): Match[] {
	const sides = new Map(
		snapshots.flatMap(({ games: listed }) =>
			listed.map((game) => [game.id, game.teams] as const),
		),
	);
	return games.flatMap(({ id, league, digest }) => {
		const teams = sides.get(id);
		const blue = teams?.find(({ side }) => side === "blue")?.id;
		const red = teams?.find(({ side }) => side === "red")?.id;
		// A game's id is its series' and its number.
		const series = id.replace(/_[^_]*$/, "");
		return blue && red
			? [{ game: digest, league, series, teams: [blue, red] }]
			: [];
	});
}

/** The log odds of each team's wins in its league out of the match's series, blue's less red's. */
function levels(matches: readonly Match[]) {
	const played = new Map<string, { series: string; won: boolean }[]>();
	for (const { game, league, series, teams } of matches)
		teams.forEach((team, side) => {
			const key = `${league}/${team}`;
			const list = played.get(key) ?? [];
			list.push({ series, won: game.winner === (side === 0 ? 100 : 200) });
			played.set(key, list);
		});
	const oddsOf = (league: string, team: string, series: string) => {
		const rest = (played.get(`${league}/${team}`) ?? []).filter(
			(other) => other.series !== series,
		);
		const won = rest.filter((other) => other.won).length;
		return Math.log((won + 2) / (rest.length - won + 2));
	};
	return ({ league, series, teams: [blue, red] }: Match) =>
		oddsOf(league, blue, series) - oddsOf(league, red, series);
}

/**
 * The weight of gold in each contest and span. `EARLY_WEIGHT` of the core
 * (`contests/gold.ts`) is a span's slope over that from 15:00. Its games were
 * those whose teams their final gold and length told: 1,579, for the 1,703
 * found here by their id.
 */
export function goldWeights(
	games: readonly TimelineGame[],
	snapshots: readonly RealSnapshot[],
): Omit<RealProGold, "provenance" | "games"> {
	const matches = matchesOf(games, snapshots);
	const levelOf = levels(matches);
	const takes = matches.flatMap((match) => {
		const level = levelOf(match);
		return Object.entries(takesOf(match.game)).flatMap(([contest, list]) =>
			list.map(([second, team]) => ({
				contest,
				second,
				known: [1, leadOf(match.game, 100, second), level],
				won: team === 100,
			})),
		);
	});
	const slope = (contest: Contest, [from, to]: readonly [number, number]) => {
		const cases: readonly Case[] = takes.filter(
			(take) =>
				take.contest === contest && take.second >= from && take.second < to,
		);
		return {
			takes: cases.length,
			slope: Math.round(10_000 * (logit(cases, 3)[1] ?? 0)),
		};
	};
	const of = (contest: Contest) => ({
		until15: slope(contest, spans.until15),
		until20: slope(contest, spans.until20),
		from15: slope(contest, spans.from15),
	});
	return {
		matched: matches.length,
		fight: of("fight"),
		siege: of("siege"),
		objective: of("objective"),
	};
}
