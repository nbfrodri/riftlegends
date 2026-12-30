import type { PlayerContract } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { projectSchedule } from "../../competition/season-views";
import { sackable } from "../career.fixtures";
import {
	change,
	enrich,
	type MarketGame,
	marketCareer,
	marketOf,
	sign,
} from "../market.fixtures";
import { clubAppraiser } from "../market-appraisal";
import type { MarketState } from "../market-people";
import { setLevels } from "../market-players.fixtures";
import { restOn } from "../season-days";
import type { PlayerNeed } from "./players";

export const need: PlayerNeed = {
	role: "top",
	minLevel: 70,
	maxAge: 25,
	transfers: 20_000_000,
	wages: 20_000_000,
	profile: "winNow",
};

/** The career rests on `day`, with nothing played on the way. */
export function rest(game: MarketGame, day: number) {
	const { career, season } = marketOf(game);
	change(game, {
		season: { ...career.season, season: restOn(season, day).season },
	});
}

/** The day of the last series of the season. */
export const lastDay = (game: MarketGame) =>
	projectSchedule(marketOf(game).season).at(-1)?.day ?? 0;

export const target = "shoal-top";
export const others = [
	"shoal-sub",
	"sunspoke-top",
	"sunspoke-sub",
	"breakwater-top",
	"breakwater-sub",
];

export function league(level = 80, free = false) {
	const game = marketCareer({ free });
	if (!free)
		game.move({
			type: "contract.released",
			player: "sunspoke-mid",
			team: "sunspoke",
		});
	enrich(game, "forge");
	setLevels(game, {
		"forge-top": 70,
		"forge-sub": 65,
		[target]: level,
		...Object.fromEntries(others.map((id) => [id, 60])),
	});
	sign(game, target, { buyout: 50_000, untilSeason: 2026 });
	return game;
}

// Choose the two edges of the preimage of a public range. Changing the seed
// also changes the player's own peak and his secret acceptance threshold.
export function edge(state: MarketState, id: string, high: boolean) {
	const appraise = clubAppraiser(state, "forge");
	let lo = 50_000;
	let hi = 200_000;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		const range = appraise(id, mid);
		if (high ? range.max <= 130_000 : range.min < 70_000) lo = mid + 1;
		else hi = mid;
	}
	return high ? lo - 1 : lo;
}

type PlayerId = PlayerContract["player"];
type Season = MarketState["season"];

/** The series each club has played in its last split. */
export const SERIES = 6;
const ABROAD = "nightjar";
const NEWCOMERS = [target, ...others];

const candidate = fc.record({
	level: fc.integer({ min: 79, max: 81 }),
	age: fc.integer({ min: 18, max: 27 }),
	buyout: fc.constantFrom(20_000, 50_000, 2_000_000),
	expires: fc.boolean(),
	listed: fc.boolean(),
	/** Where he started: at his club, in the user's region or as an import. */
	origin: fc.constantFrom("club", "home", "abroad"),
	/** The series of the last split he sat out. */
	missed: fc.integer({ min: 0, max: SERIES }),
	joined: fc.boolean(),
	free: fc.boolean(),
});
type Facts = typeof candidate extends fc.Arbitrary<infer T> ? T : never;

/** A pool of candidates of every kind, and a club with or without a place. */
export const pools = fc.record({
	players: fc.dictionary(fc.constantFrom(...NEWCOMERS), candidate, {
		minKeys: NEWCOMERS.length,
		maxKeys: NEWCOMERS.length,
		noNullPrototype: true,
	}),
	vacancy: fc.boolean(),
	/** Whether two of the other starters are imports, all the league allows. */
	slotsTaken: fc.boolean(),
	squadFull: fc.boolean(),
});
export type Pool = typeof pools extends fc.Arbitrary<infer T> ? T : never;

/** Every club but the user's plays in another region. */
const regionsOf = ({ graph }: Season) => ({
	...graph,
	teams: new Map(
		[...graph.teams].map(([id, team]) => [
			id,
			id === "forge" ? team : { ...team, region: "faraway" },
		]),
	),
});

const recordsOf = (players: Pool["players"]) =>
	new Map(
		["shoal", "sunspoke", "breakwater"].flatMap((team) =>
			Array.from({ length: SERIES }, (_, i) => [
				`${team}-${i}`,
				{
					competition: "rift-league",
					stage: "playoffs",
					teams: [team, "forge"],
					games: [
						{
							lines: Object.entries(players)
								.filter(
									([id, { missed }]) => id.startsWith(team) && i >= missed,
								)
								.map(([player]) => ({ player })),
						},
					],
				},
			]),
		),
	) as never as Season["records"];

/** `game`, a `league()`, with the facts of `pool`. */
export function poolIn(game: MarketGame, pool: Pool): MarketState {
	const { career, season } = marketOf(game);
	const { players, vacancy, slotsTaken, squadFull } = pool;
	const { content } = season;
	const { roster } = content;
	if (!roster?.players) throw new Error("no roster");
	const chosen = (keep: (facts: Facts) => boolean) =>
		NEWCOMERS.filter((id) => {
			const facts = players[id];
			return facts && keep(facts);
		}) as PlayerId[];
	const starts: Readonly<Record<string, string>> = {
		...Object.fromEntries(
			chosen(({ origin }) => origin === "home").map((id) => [id, "forge"]),
		),
		...Object.fromEntries(
			chosen(({ origin }) => origin === "abroad").map((id) => [id, ABROAD]),
		),
		...(slotsTaken && { "forge-mid": ABROAD, "forge-bot": ABROAD }),
	};
	const [mid] = roster.players.filter(({ id }) => id === "forge-mid");
	const contract = career.contracts.find(
		(own) => "player" in own && own.player === "forge-mid",
	);
	if (!mid || !contract) throw new Error("no mid");
	const spare = Array.from(
		{ length: squadFull ? 20 : 0 },
		(_, i) => `forge-spare-${i}` as PlayerId,
	);
	const origins = career.content.content;
	const played: Season = {
		...season,
		graph: regionsOf(season),
		formats: sackable(season.formats).formats,
		records: recordsOf(players),
		content: {
			...content,
			roster: {
				...roster,
				players: [
					...roster.players
						.filter(
							({ team, role }) =>
								!(vacancy && team === "forge" && role === "top"),
						)
						.map((player) => ({
							...player,
							level: players[player.id]?.level ?? player.level,
							team: players[player.id]?.free ? null : player.team,
						})),
					...spare.map((id) => ({ ...mid, id, sub: true })),
				],
			},
		},
	};
	return {
		day: 999,
		career: {
			...career,
			season: { ...career.season, season: played },
			content: {
				...career.content,
				content: {
					...origins,
					players: origins.players.map((player) => ({
						...player,
						team: starts[player.id] ?? player.team,
					})),
				},
			},
			contracts: [
				...career.contracts.map((own) => {
					const facts = "player" in own ? players[own.player] : undefined;
					return facts
						? {
								...own,
								buyout: facts.buyout as typeof own.salary,
								untilSeason: facts.expires ? 2026 : 2028,
							}
						: own;
				}),
				...spare.map((player) => ({ ...contract, player })),
			] as typeof career.contracts,
			market: {
				...career.market,
				listed: chosen(({ listed, free }) => listed && !free),
				joined: Object.fromEntries(
					chosen(({ joined }) => joined).map((id) => [id, season.year]),
				),
			},
		},
		season: played,
	};
}
