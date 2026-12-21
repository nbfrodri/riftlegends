import {
	type ContentDatabase,
	contentDatabase,
	seriesOptions,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { expect, it } from "vitest";
import { careerCore, draftTurn } from "./career.fixtures";
import { careerContent } from "./saved-career";

const swap = [
	{
		type: "market.transferred",
		player: "forge-top",
		from: "forge",
		to: "shoal",
	},
	{
		type: "market.transferred",
		player: "shoal-top",
		from: "shoal",
		to: "forge",
	},
];
const expired = {
	type: "contract.expired",
	player: "forge-top",
	team: "forge",
};

function start() {
	const game = careerCore();
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	return game;
}

it("the last move decides each player's only club without changing the saved copy (Q1, Q2)", () => {
	const game = start();
	const initial = game.session();
	const content = careerContent(initial.state);
	const players = () =>
		(game.query("content.database", {}) as ContentDatabase).players;
	const original = players();
	fc.assert(
		fc.property(
			fc.array(
				fc.record({
					player: fc.constantFrom("forge-top", "shoal-top", "forge-mid"),
					to: fc.constantFrom("forge", "shoal", "breakwater", null),
				}),
			),
			(changes) => {
				const expected = new Map<string, string | null>(
					original.map((p) => [p.id, p.team]),
				);
				const facts = changes.map(({ player, to }) => {
					const from = expected.get(player);
					expected.set(player, to);
					return to === null
						? { type: "contract.expired", player, team: from }
						: { type: "market.transferred", player, from, to };
				});
				game.restore(initial);
				game.move(...facts);
				expect(players().map((p) => [p.id, p.team])).toEqual([...expected]);
			},
		),
	);
	expect(careerContent(game.session().state)).toBe(content);
});

it("shows a free agent in the database only, then fields him at his new club (Q2)", () => {
	const game = start();
	game.move(expired);
	const player = () =>
		contentDatabase
			.parse(game.query("content.database", { content: "fictional" }))
			.players.find((p) => p.id === expired.player);
	expect(player()?.team).toBeNull();
	const starters = () =>
		seriesOptions
			.parse(game.query("series.options", {}))
			.teams.flatMap((t) =>
				t.players.filter((p) => p.id === expired.player).map(() => t.id),
			);
	expect(starters()).toEqual([]);
	expect(
		game.query("team.profile", { team: "forge" }).players,
	).not.toContainEqual(expect.objectContaining({ id: expired.player }));
	game.move(
		{
			type: "market.transferred",
			player: expired.player,
			from: null,
			to: "shoal",
		},
		{ type: "contract.expired", player: "shoal-top", team: "shoal" },
	);
	expect(player()?.team).toBe("shoal");
	expect(starters()).toEqual(["shoal"]);
});

it("does not simulate a vacant role with a released starter", () => {
	const game = start();
	game.move(expired);
	while (!game.season()?.season?.pending)
		game.send("season.playDay", { day: game.query("season.overview", {}).day });
	expect(
		game.attempt("season.simulateSeries", {
			series: game.season()?.season?.pending,
		}),
	).toMatchObject({ ok: false, error: { code: "invalid-format" } });
});

it("the user's draft and match use the new starter (Q1)", () => {
	const game = start();
	game.move(...swap);
	const options = seriesOptions.parse(
		game.query("series.options", { content: "fictional" }),
	);
	expect(options.teams.find((t) => t.id === "forge")?.players).toContainEqual(
		expect.objectContaining({ id: "shoal-top" }),
	);
	while (!game.season()?.season?.pending)
		game.send("season.playDay", { day: game.query("season.overview", {}).day });
	game.send("season.playSeries", { series: game.season()?.season?.pending });
	while (!game.season()?.human?.state.matches.length) draftTurn(game, "forge");
	const match = (
		game.query("match.view", { game: 1 }).facts as {
			type: string;
			players?: unknown[];
		}[]
	).find((f) => f.type === "match.ended");
	expect(match?.players).toContainEqual(
		expect.objectContaining({ player: "shoal-top", team: "forge" }),
	);
});
