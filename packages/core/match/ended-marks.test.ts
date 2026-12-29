import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { type EndedGame, gameSums } from "../stats/sums";
import { lazy } from "../test/lazy";
import type { Contest } from "./contests/contest";
import { matchSetup } from "./fixtures/setup";
import { playGame } from "./play";

// Plan 42, S1 to S6 (#1332, #1374): what `match.ended` records of each game is
// what its own map and events say.

type Played = ReturnType<typeof playGame>;
const SIDES: readonly Side[] = ["blue", "red"];
const games = lazy(() =>
	Array.from({ length: 24 }, (_, seed) => playGame(matchSetup({ seed }))),
);
const endedOf = ({ facts }: Played) => facts.at(-1) as unknown as EndedGame;

/** A game whose nexus falls at `second` of `minute`, with the `plays` before. */
const endingAt = (
	minute: number,
	second: number,
	...plays: readonly Contest[]
) => {
	const nexus: Contest = {
		id: 90,
		due: (state) => state.minute === minute,
		window: () => [second, second],
		resolve: () => [
			{
				kind: "nexus",
				side: "blue",
				zone: "base-red",
				second,
				kills: [],
				causes: [],
				gold: { blue: 0, red: 0 },
				chance: 5000,
			},
		],
	};
	return playGame(matchSetup(), [...plays, nexus]);
};

describe("S1 · the marks at 10:00 and 15:00", () => {
	it("are the gold and the CS of the map of that minute", () => {
		for (const game of games())
			for (const minute of [10, 15] as const) {
				const map = game.snapshots.find((s) => s.minute === minute);
				endedOf(game).players.forEach((line, i) => {
					expect(line.player).toBe(map?.players[i]?.player);
					expect(line[`gold${minute}`]).toBe(map?.players[i]?.gold);
					expect(line[`cs${minute}`]).toBe(map?.players[i]?.cs);
				});
			}
	});

	it("give the experience of the level the map shows, growing until 15:00", () => {
		const { levels } = matchSetup().match.rules.experience;
		for (const game of games())
			for (const minute of [10, 15] as const) {
				const map = game.snapshots.find((s) => s.minute === minute);
				endedOf(game).players.forEach((line, i) => {
					const xp = line[`xp${minute}`] ?? -1;
					expect(1 + levels.filter((total) => total <= xp).length).toBe(
						map?.players[i]?.level,
					);
					expect(line.xp15 ?? 0).toBeGreaterThan(line.xp10 ?? 0);
				});
			}
	});

	it("are missing when the game ends before their second", () => {
		const keys = (game: Played) =>
			Object.keys(endedOf(game).players[0] ?? {}).filter((key) =>
				/^(gold|cs|xp)1/.test(key),
			);
		const at10 = ["cs10", "gold10", "xp10"];
		expect(keys(endingAt(10, 59))).toEqual([]);
		expect(keys(endingAt(11, 0)).sort()).toEqual(at10);
		expect(keys(endingAt(15, 59)).sort()).toEqual(at10);
		expect(keys(endingAt(16, 0)).sort()).toEqual(
			[...at10, "cs15", "gold15", "xp15"].sort(),
		);
	});

	it("count the whole CS of the last map as `cs`", () => {
		for (const game of games())
			expect(endedOf(game).players.map(({ cs }) => cs)).toEqual(
				game.snapshots.at(-1)?.players.map(({ cs }) => cs),
			);
	});
});

describe("S3 and S4 · solo kills and first blood", () => {
	const killsOf = (game: Played) => game.events.flatMap((e) => e.kills);

	it("count every kill without assists, marked in the lane or not, and never write a 0", () => {
		let unmarked = 0;
		for (const game of games()) {
			const lone = killsOf(game).filter((k) => k.assists.length === 0);
			unmarked += lone.filter((k) => !k.soloKill).length;
			for (const line of endedOf(game).players) {
				const own = lone.filter((k) => k.killer === line.player).length;
				expect(line.soloKills).toBe(own || undefined);
				expect("soloKills" in line).toBe(own > 0);
			}
		}
		expect(unmarked).toBeGreaterThan(0);
	});

	it("name the killer and the assistants of the first kill, and nobody else", () => {
		for (const game of games()) {
			const first = killsOf(game).find((k) => k.firstBlood);
			for (const line of endedOf(game).players)
				expect(line.firstBlood).toBe(
					line.player === first?.killer
						? "kill"
						: first?.assists.includes(line.player)
							? "assist"
							: undefined,
				);
		}
	});

	it("are absent in a game without kills", () => {
		for (const line of endedOf(endingAt(20, 0)).players) {
			expect(line).not.toHaveProperty("firstBlood");
			expect(line).not.toHaveProperty("soloKills");
		}
	});
});

describe("S5 and S6 · firsts and dragons", () => {
	it("are the side of the first event of each kind and the dragons of the map", () => {
		for (const game of games()) {
			const { firsts, dragons } = endedOf(game);
			const first = (kind: MatchEvent["kind"]) =>
				game.events.find((e) => e.kind === kind)?.side ?? null;
			expect(firsts).toEqual({
				tower: first("tower"),
				dragon: first("dragon"),
				herald: first("herald"),
				baron: first("baron"),
			});
			const map = game.snapshots.at(-1);
			expect(dragons).toEqual({
				blue: map?.blue.dragons,
				red: map?.red.dragons,
			});
		}
	});

	it("leave the elder out of the dragons", () => {
		const elder = games().find((g) => g.events.some((e) => e.kind === "elder"));
		expect(elder).toBeDefined();
		const taken = elder?.events.filter((e) => e.kind === "dragon") ?? [];
		const { dragons } = endedOf(elder as Played);
		expect((dragons?.blue ?? 0) + (dragons?.red ?? 0)).toBe(taken.length);
	});

	it("are null and 0 when nobody took them", () => {
		const { firsts, dragons } = endedOf(endingAt(12, 0));
		expect(firsts).toEqual({
			tower: null,
			dragon: null,
			herald: null,
			baron: null,
		});
		expect(dragons).toEqual({ blue: 0, red: 0 });
	});
});

it("fills every sum of the season's stats, wards and damage taken included", () => {
	for (const game of games()) {
		const { players, teams } = gameSums(endedOf(game));
		for (const { sums } of players)
			expect(sums).toMatchObject({
				csGames: 1,
				detailedGames: 1,
				wardGames: 1,
				games10: 1,
				games15: 1,
			});
		for (const { sums } of teams)
			expect(sums).toMatchObject({ detailedGames: 1, dragonGames: 1 });
		for (const side of SIDES) {
			const own = players.slice(...(side === "blue" ? [0, 5] : [5, 10]));
			expect(own).toHaveLength(ROLES.length);
			expect(own.reduce((n, { sums }) => n + sums.damageTaken, 0)).toBe(
				own[0]?.sums.teamDamageTaken,
			);
		}
	}
});
