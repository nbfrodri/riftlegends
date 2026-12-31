import { describe, expect, it } from "vitest";
import en from "../locales/en.json";
import es from "../locales/es.json";
import { createI18n, newsText, returnText, stillInText } from "../src/index";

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
	clubs: ["Forge", "Tide"],
	count: 7,
	place: 2,
	percent: 18,
	fee: 500,
	spent: 900,
	rating: 87,
	age: 19,
	score: [3, 1] as const,
	split: "winter" as const,
	stage: "middleGroup",
	goal: "roadToMsi",
	decision: "board-challenge",
	pledge: { kind: "place", target: "final" } as const,
};
const LOCALES = ["es", "en"] as const;

const catalogs: Record<string, Record<string, string>> = { es, en };
const newsKeys = Object.keys(es).filter((key) =>
	/^news\.(?!(name|of|phase|fromPhase|missed|finish)\.)/.test(key),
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
			...["split", "of", "name", "clubs", "number", "pair"],
			...["league", "ofLeague", "stage", "goal"],
			...["phase", "fromPhase", "missed", "finish"],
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
		["es", ["Tide"], "Queda fuera Tide; siguen 4"],
		["es", ["Forge", "Tide"], "Quedan fuera Forge y Tide; siguen 4"],
		["en", ["Tide"], "Out: Tide; 4 still in"],
	])("counts in %s who is out: %j (#2234)", async (locale, clubs, detail) => {
		const { t } = await createI18n(locale);
		const told = { competition: "CBLOL", clubs, count: 4 };
		const line = { template: "playoffsOut", variant: 1, values: told };
		expect(newsText(t, line, names, locale)).toEqual({
			title:
				locale === "es"
					? "Más eliminados en los playoffs del CBLOL"
					: "More teams out of the CBLOL playoffs",
			detail,
		});
	});

	const LCK = { competition: "LCK", split: "spring", goal: "roadToMsi" };
	const KT = { ...LCK, club: "KT Rolster", rival: "T1", place: 7 };
	const LPL = { competition: "LPL", split: "winter", stage: "middleGroup" };
	it.each([
		[
			...["es", "regularMissed", { ...KT, stage: "rounds1And2" }],
			"KT Rolster se queda sin Road to MSI",
			"Rondas 1 y 2: puesto 7; el primero es T1",
		],
		[
			...["en", "regularMissed", { ...KT, stage: "rounds1And2" }],
			"KT Rolster miss the Road to MSI",
			"Rounds 1 and 2: place 7; T1 top the table",
		],
		[
			...["es", "group", { ...LCK, club: "T1", clubs: ["KT", "DRX"] }],
			...["", "KT y DRX se quedan sin Road to MSI"],
		],
		[
			...["es", "group", { ...LCK, club: "T1", clubs: ["KT"] }],
			...["", "KT se queda sin Road to MSI"],
		],
		[
			...["en", "group", { ...LCK, club: "T1", clubs: ["KT", "DRX"] }],
			...["", "KT and DRX miss the Road to MSI"],
		],
		[
			...["es", "group", { ...LPL, club: "Team WE", clubs: ["LNG"] }],
			"Grupo intermedio de la LPL: Team WE acaba primero",
			"Queda fuera del Winter Split de la LPL: LNG",
		],
		[
			...["en", "group", { ...LPL, club: "Team WE", clubs: ["LNG"] }],
			"LPL Middle group: Team WE finish first",
			"Out of the LPL Winter Split: LNG",
		],
		[
			...["es", "regularOut", { ...KT, competition: "LEC", goal: undefined }],
			"KT Rolster queda fuera del Spring Split de la LEC",
			"Acaba en el puesto 7; el primero es T1",
		],
		[
			...["es", "playoffsEnd", { ...LCK, clubs: ["T1"] }],
			"Todo decidido en el Road to MSI de la LCK",
			"Queda fuera T1",
		],
	] as [string, string, object, string, string][])(
		"names in %s what a club misses: %s %j (#2234)",
		async (locale, template, told, title, detail) => {
			const { t } = await createI18n(locale);
			const line = { template, variant: 0, values: told };
			const text = newsText(t, line, names, locale);
			if (title) expect(text.title).toBe(title);
			expect(text.detail).toBe(detail);
		},
	);

	it.each([
		["es", "Siguen Forge y Shoal"],
		["en", "Still in: Forge and Shoal"],
	])("says in %s who is still in (#2234)", async (locale, text) => {
		const { t } = await createI18n(locale);
		const clubs = [
			{ club: "Forge", isOut: false },
			{ club: "Shoal", isOut: false },
			{ club: "Tide", isOut: true },
		];
		expect(stillInText(t, clubs, names, locale)).toBe(text);
	});

	it.each([
		["es", "Decididas las plazas del CBLOL en Worlds", "Va Forge"],
		["en", "The CBLOL places at Worlds are decided", "Going: Forge"],
	])(
		"names in %s a league and its event (#2234)",
		async (locale, title, detail) => {
			const { t } = await createI18n(locale);
			const told = {
				competition: "worlds",
				leagues: ["CBLOL"],
				clubs: ["Forge"],
			};
			const line = { template: "qualified", variant: 0, values: told };
			const named = {
				...names,
				competition: (id: string) => (id === "worlds" ? "Worlds" : id),
			};
			expect(newsText(t, line, named, locale)).toEqual({ title, detail });
		},
	);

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

	it.each([
		["es", "LEC", "Vuelve la LEC el 17 de enero"],
		["es", "CBLOL", "Vuelve el CBLOL el 17 de enero"],
		["es", "worlds", "Vuelve Worlds el 17 de enero"],
		["en", "LEC", "The LEC returns on January 17"],
		["en", "msi", "MSI returns on January 17"],
	])("says in %s when %s returns (#2234)", async (locale, id, text) => {
		const { t } = await createI18n(locale);
		const date = locale === "es" ? "17 de enero" : "January 17";
		expect(returnText(t, id, date, names)).toBe(text);
	});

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
