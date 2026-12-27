import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import type { GameDigest, Lane, Team } from "./timelines.ts";

// Sieges of plan 45, E3 (#1397): a team's plates of one lane tower, each
// 30 s or less after the last, from 15:00, that leave the tower up (those
// before it, `timeline-early-plates.ts`, #2028). In 2026
// every lane tower that falls has lost its five plates and the last falls
// with it, so a group of plates that ends as its tower falls is the tower's.

type Sieges = RealProPlays["sieges"];

/** Where the phases start: 15:00, 20:00, 25:00, 30:00 and 35:00. */
const phaseStarts = [15, 20, 25, 30, 35].map((minute) => minute * 60);
/** Most seconds between two plates of one siege. */
const plateGap = 30;
/** Seconds after a siege its pit's objective still makes it a poke. */
const pokeWindow = 90;
/** The highest tier with plates: the base tower. */
const baseTier = 3;
const lanes = ["top", "mid", "bot"] as const;
const teams = [100, 200] as const;
/** The lanes next to each pit. */
const nextToPit: Readonly<Record<string, readonly Lane[]>> = {
	dragon: ["bot", "mid"],
	baron: ["top", "mid"],
	herald: ["top", "mid"],
};

const other = (team: Team): Team => (team === 100 ? 200 : 100);

interface Siege {
	readonly lane: Lane;
	readonly team: Team;
	readonly first: number;
	readonly last: number;
	readonly plates: number;
}

/** The phase that holds `second`, from 15:00; -1 before. */
const phaseOf = (second: number) =>
	phaseStarts.reduce((found, start, i) => (second >= start ? i : found), -1);

/**
 * The groups of plates `team` took of `lane`: a plate joins the last group
 * 30 s or less after it unless a tower of the lane fell since its last plate. Each
 * group says whether its last plate fell with a tower.
 */
export function groups(game: GameDigest, lane: Lane, team: Team) {
	const falls = game.turrets
		.filter(
			([, owner, at, tier]) =>
				owner === other(team) && at === lane && tier <= baseTier,
		)
		.map(([second]) => second);
	const seconds = game.plates
		.filter(([at, taker]) => at === lane && taker === team)
		.map(([, , second]) => second)
		.sort((a, b) => a - b);
	const found: { first: number; last: number; plates: number }[] = [];
	for (const second of seconds) {
		const current = found.at(-1);
		const apart = current
			? second - current.last > plateGap ||
				falls.some((fell) => fell >= current.last && fell < second)
			: true;
		if (current && !apart) {
			current.last = second;
			current.plates++;
		} else found.push({ first: second, last: second, plates: 1 });
	}
	return found.map((group) => ({ ...group, fell: falls.includes(group.last) }));
}

function siegesOf(game: GameDigest): Siege[] {
	return lanes.flatMap((lane) =>
		teams.flatMap((team) =>
			groups(game, lane, team)
				.filter((group) => !group.fell && phaseOf(group.first) >= 0)
				.map(({ first, last, plates }) => ({
					lane,
					team,
					first,
					last,
					plates,
				})),
		),
	);
}

/** Seconds of each phase a team's lane stood with a lane tower in it. */
function standing(game: GameDigest, rate: [number, number][]) {
	for (const lane of lanes)
		for (const owner of teams) {
			const gone =
				game.turrets.find(
					([, team, at, tier]) =>
						team === owner && at === lane && tier === baseTier,
				)?.[0] ?? game.end;
			const until = Math.min(gone, game.end);
			phaseStarts.forEach((from, i) => {
				const to = phaseStarts[i + 1] ?? Number.POSITIVE_INFINITY;
				const row = rate[i] as [number, number];
				row[1] += Math.max(0, Math.min(to, until) - from);
			});
		}
}

/** The first objective of a pit next to the siege's lane within 90 s after it. */
const pokedObjective = (game: GameDigest, siege: Siege) =>
	game.objectives.find(
		([second, kind]) =>
			second > siege.last &&
			second <= siege.last + pokeWindow &&
			(nextToPit[kind] ?? []).includes(siege.lane),
	);

/** The pro sieges (E3): their rate by phase, their plates and the pokes. */
export function sieges(games: readonly GameDigest[]): Sieges {
	const rate = phaseStarts.map(() => [0, 0] as [number, number]);
	const plates = [0, 0, 0, 0];
	const pokes: [number, number] = [0, 0];
	for (const game of games) {
		standing(game, rate);
		for (const siege of siegesOf(game)) {
			(rate[phaseOf(siege.first)] as [number, number])[0]++;
			const bucket = Math.min(siege.plates, plates.length) - 1;
			plates[bucket] = (plates[bucket] ?? 0) + 1;
			const poked = pokedObjective(game, siege);
			if (!poked) continue;
			pokes[0]++;
			if (poked[2] === siege.team) pokes[1]++;
		}
	}
	return { rate, plates, pokes };
}
