import { describe, expect, it } from "vitest";
import en from "../locales/en.json";
import es from "../locales/es.json";
import { createI18n, newsText } from "../src/index";

// Plan 22, N4 and N5 (#2043): what a news item reads like in each language.

const names = {
	team: (id: string) => id,
	player: (id: string) => id,
	staff: (id: string) => id,
	competition: (id: string) => id,
	money: (dollars: number) => `$${dollars}`,
};
const values = {
	club: "Forge",
	rival: "Shoal",
	player: "Kestrel",
	manager: { nick: "Dhuta" },
	hired: { nick: "Veymor" },
	competition: "LCK",
	players: ["Ash", "Birch", "Cedar", "Dogwood", "Elm"],
	leagues: ["LCK", "LPL"],
	place: 2,
	percent: 18,
	fee: 500,
	spent: 900,
	rating: 87,
	age: 19,
	score: [3, 1] as const,
	split: "winter" as const,
	decision: "board-challenge",
	pledge: { kind: "place", target: "final" } as const,
};
const LOCALES = ["es", "en"] as const;

const catalogs: Record<string, Record<string, string>> = { es, en };
const newsKeys = Object.keys(es).filter((key) =>
	/^news\.(?!name\.|of\.)/.test(key),
);
const templates = [...new Set(newsKeys.map((key) => key.split(".")[1] ?? ""))];

describe("the text of the news", () => {
	it.each(LOCALES)("reads in %s (N4)", async (locale) => {
		const { t } = await createI18n(locale);
		const told = templates.flatMap((template) => {
			const of = (variant: number) =>
				newsText(t, { template, variant, values }, names, locale);
			return [of(0).title, of(1).title, `  ${of(0).detail}`];
		});
		expect(told.join("\n")).toMatchSnapshot();
	});

	it.each(LOCALES)("names in %s only what the item carries (N5)", (locale) => {
		const allowed = [
			...["club", "rival", "person", "manager", "hired"],
			...["competition", "players", "leagues", "place", "percent", "fee"],
			...["score", "spent", "rating", "age", "decision", "pledge"],
			...["split", "of", "name"],
		];
		for (const key of newsKeys) {
			const text = catalogs[locale]?.[key] ?? "";
			for (const [, name] of text.matchAll(/\{\{\s*(\w+)/g))
				expect(allowed, key).toContain(name);
			// Nobody is quoted: only sporting facts.
			expect(text, key).not.toMatch(/["«»“”]/);
		}
	});

	it.each([
		["es", "Forge gana el Winter Split de la LEC"],
		["en", "Forge win the LEC Winter Split"],
	])("names the split of a title in %s (#2234)", async (locale, title) => {
		const { t } = await createI18n(locale);
		const told = { club: "Forge", competition: "LEC", split: "winter" };
		expect(
			newsText(
				t,
				{ template: "titleSplit", variant: 0, values: told },
				names,
				locale,
			),
		).toEqual({ title, detail: null });
	});

	it.each([
		["es", "El equipo de la semana del MSI"],
		["en", "The team of the week at MSI"],
	])(
		"names in %s the event of a team of the week (#2234)",
		async (locale, title) => {
			const { t } = await createI18n(locale);
			const told = { template: "weekly", variant: 0 };
			expect(
				newsText(t, { ...told, values: { competition: "msi" } }, names, locale)
					.title,
			).toBe(title);
		},
	);

	it("names the internationals with their own article", async () => {
		const { t } = await createI18n("es");
		const title = (competition: string) =>
			newsText(
				t,
				{
					template: "title",
					variant: 0,
					values: { club: "Forge", competition },
				},
				names,
				"es",
			).title;
		expect(["LEC", "msi", "worlds", "first-stand"].map(title)).toEqual([
			"Forge gana la LEC",
			"Forge gana el MSI",
			"Forge gana Worlds",
			"Forge gana el First Stand",
		]);
	});
});
