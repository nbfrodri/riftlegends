import {
	DRAKES,
	type Drake,
	type MapSnapshot,
	type MatchView,
	type SeriesOptions,
} from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { type GameResult, readGame } from "../src/renderer/draft/result-data";
import { SeriesReport } from "../src/renderer/draft/result-series";
import { TeamSummary } from "../src/renderer/draft/result-summary";
import { renderInLocale } from "./render-in-locale";

const options = {
	champions: [],
	teams: [
		{ id: "forge", name: "Forge", players: [] },
		{ id: "shoal", name: "Shoal", players: [] },
	],
} as unknown as SeriesOptions;
vi.mock("../src/renderer/draft/session", async (original) => ({
	...(await original<typeof import("../src/renderer/draft/session")>()),
	useSeriesOptions: () => options,
}));

afterEach(cleanup);

type Taken = readonly (readonly ["blue" | "red", Drake | undefined])[];

const mapSide = (taken: Taken, side: "blue" | "red"): MapSnapshot["blue"] => {
	const own = taken.filter(([by]) => by === side).map(([, drake]) => drake);
	const typed = own.filter((drake) => drake !== undefined);
	return {
		gold: 0,
		kills: 0,
		towers: { top: 0, mid: 0, bot: 0 },
		nexusTowers: 0,
		nexusRespawns: [],
		inhibitors: { top: null, mid: null, bot: null },
		dragons: own.length,
		...(typed.length > 0 && { drakes: typed }),
		soul: own.length >= 4,
		...(typed[3] && { soulType: typed[3] }),
		grubs: 0,
		heralds: 0,
		barons: 0,
		elders: 0,
		buffs: { herald: null, baron: null, elder: null },
	};
};

/** A game of only dragons, whose key moment is the last one. */
function played(taken: Taken): GameResult {
	const view = {
		game: 1,
		facts: [
			{ type: "match.started", game: 1, blue: "forge", red: "shoal" },
			...taken.map(([side, drake], i) => ({
				type: "match.event",
				game: 1,
				minute: 6 + i * 5,
				second: 0,
				kind: "dragon",
				side,
				zone: "dragon-pit",
				kills: [],
				gold: { blue: 0, red: 0 },
				chance: 5000,
				causes: [],
				...(drake && { drake }),
			})),
			{
				type: "match.ended",
				game: 1,
				winner: "forge",
				duration: 2400,
				players: [],
				decisive: [{ event: taken.length - 1, swing: 100 }],
			},
		],
		snapshots: [
			{
				minute: 40,
				blue: mapSide(taken, "blue"),
				red: mapSide(taken, "red"),
				players: [],
			},
		],
	} as unknown as MatchView;
	const game = readGame(view);
	if (!game) throw new Error("no game");
	return game;
}

const soul: Taken = [
	["red", "ocean"],
	["blue", "cloud"],
	["blue", "mountain"],
	["blue", "mountain"],
	["blue", "mountain"],
];
const old: Taken = [
	["blue", undefined],
	["blue", undefined],
	["blue", undefined],
	["blue", undefined],
];

describe("the dragons' types in the result (#913)", () => {
	test.each([
		["es-ES", "Dragones", ["nube y montaña ×3", "Alma de montaña"], ["océano"]],
		["en-US", "Dragons", ["cloud and mountain ×3", "Mountain soul"], ["ocean"]],
	])(
		"in %s the dragons of each side say their types, and the soul its own",
		async (locale, name, blue, red) => {
			await renderInLocale(
				<TeamSummary game={played(soul)} sides={["blue", "red"]} />,
				locale,
			);
			const row = screen.getByRole("row", { name: new RegExp(name) });
			const [first, second] = within(row).getAllByRole("cell");
			for (const text of blue) expect(first?.textContent).toContain(text);
			for (const text of red) expect(second?.textContent).toContain(text);
			// One icon per dragon, for the eye alone.
			expect(first?.querySelectorAll("[data-drake]")).toHaveLength(4);
			expect(second?.querySelectorAll("[data-drake]")).toHaveLength(1);
			expect(second?.textContent).not.toMatch(/alma|soul/i);
		},
	);

	test("a screen reader hears the types once, by reading or by focus", async () => {
		await renderInLocale(
			<TeamSummary game={played(soul)} sides={["blue", "red"]} />,
			"es-ES",
		);
		const row = screen.getByRole("row", { name: /Dragones/ });
		const types = within(row).getByText("nube y montaña ×3").parentElement;
		expect(types?.tabIndex).toBe(0);
		expect(types?.dataset.tooltip).toBe("Nube y montaña ×3");
		expect(types?.hasAttribute("aria-description")).toBe(false);
	});

	test("an old game shows only the count", async () => {
		await renderInLocale(
			<TeamSummary game={played(old)} sides={["blue", "red"]} />,
			"es-ES",
		);
		const row = screen.getByRole("row", { name: /Dragones/ });
		expect(
			within(row)
				.getAllByRole("cell")
				.map((cell) => cell.textContent),
		).toEqual(["4", "0"]);
	});
});

const TITLES = {
	"es-ES": {
		infernal: ["Dragón infernal para Forge", "Alma infernal para Forge"],
		mountain: ["Dragón de montaña para Forge", "Alma de montaña para Forge"],
		ocean: ["Dragón de océano para Forge", "Alma de océano para Forge"],
		cloud: ["Dragón de nube para Forge", "Alma de nube para Forge"],
		hextech: ["Dragón hextech para Forge", "Alma hextech para Forge"],
		chemtech: ["Dragón químtech para Forge", "Alma químtech para Forge"],
	},
	"en-US": {
		infernal: ["Infernal dragon for Forge", "Infernal soul for Forge"],
		mountain: ["Mountain dragon for Forge", "Mountain soul for Forge"],
		ocean: ["Ocean dragon for Forge", "Ocean soul for Forge"],
		cloud: ["Cloud dragon for Forge", "Cloud soul for Forge"],
		hextech: ["Hextech dragon for Forge", "Hextech soul for Forge"],
		chemtech: ["Chemtech dragon for Forge", "Chemtech soul for Forge"],
	},
} as const;

describe("a dragon as the key moment of a map (#913)", () => {
	const recap = async (taken: Taken, locale: string) => {
		await renderInLocale(
			<SeriesReport
				games={[played(taken)]}
				summary={{ mvp: null, lanes: [] }}
				teams={["forge", "shoal"]}
				onOpen={() => {}}
			/>,
			locale,
		);
		return screen.getAllByRole("table")[0]?.textContent;
	};

	test.each(
		(["es-ES", "en-US"] as const).flatMap((locale) =>
			DRAKES.map((type) => [locale, type] as const),
		),
	)("in %s it says it was %s, or its soul", async (locale, type) => {
		const [dragon, whole] = TITLES[locale][type];
		expect(await recap([["blue", type]], locale)).toContain(dragon);
		cleanup();
		const four = [1, 2, 3, 4].map(() => ["blue", type] as const);
		expect(await recap(four, locale)).toContain(whole);
	});

	test("in an old game it is only a dragon", async () => {
		expect(await recap(old, "es-ES")).toContain("Dragón para Forge");
	});
});
