import { describe, expect, it } from "vitest";
import { DILEMMAS } from "../../core/career/dilemmas/catalogue";
import en from "../locales/en.json";
import es from "../locales/es.json";
import { createI18n, dilemmaName, dilemmaText, pledgeText } from "../src/index";

// Plan 55, X1 to X3 (#2089): what a decision of the career reads like in each
// language, before anything is chosen.

const LOCALES = ["es", "en"] as const;
const catalogs: Record<string, Record<string, string>> = { es, en };
const TEXTS = [0, 1, 2];
const MISSES = ["counts", "trust", "sacking"] as const;

const keysOf = (catalog: Record<string, string>) =>
	Object.keys(catalog).filter((key) => key.startsWith("dilemma."));
const written = [
	...MISSES.map((miss) => `dilemma.miss.${miss}`),
	...DILEMMAS.flatMap(({ id, options }) => [
		`dilemma.${id}.name`,
		...TEXTS.map((text) => `dilemma.${id}.${text}`),
		...options.map((option) => `dilemma.${id}.option.${option.id}`),
	]),
];

const figures = {
	...{ place: 3, asked: "playoffs" as const },
	...{ wages: 5_100_000, wageCap: 5_000_000 },
};
const money = (dollars: number) => `$${dollars}`;

describe("the text of a decision", () => {
	it.each(LOCALES)("has in %s all its texts and no other (X3)", (locale) => {
		expect(keysOf(catalogs[locale] ?? {}).sort()).toEqual(written.sort());
	});

	it.each(LOCALES)(
		"reads in %s, whichever of its three (X2)",
		async (locale) => {
			const { t } = await createI18n(locale);
			const read = (
				situation: string,
				text: number,
				options: Parameters<typeof dilemmaText>[1]["options"],
			) => dilemmaText(t, { situation, text, figures, options }, money);
			const told = DILEMMAS.flatMap(({ id, options }) => [
				read(id, 0, options).name,
				...TEXTS.map((text) => `  ${read(id, text, options).text}`),
				...read(id, 0, options).options.map(({ label }) => `  [${label}]`),
			]);
			const warned = MISSES.map((miss) => ({ id: "accept", miss }));
			for (const { warning } of read("board-challenge", 0, warned).options)
				told.push(`${warning}`);
			expect(told.join("\n")).toMatchSnapshot();
		},
	);

	it.each(LOCALES)(
		"says in %s what was promised or bet (#2090)",
		async (locale) => {
			const { t } = await createI18n(locale);
			const pledges: Parameters<typeof pledgeText>[1][] = [
				{ kind: "place", target: "top4" },
				...["noSignings", "signStarter", "wagesUnderCap"].map(
					(kind) => ({ kind }) as { kind: "noSignings" },
				),
				...["qualify", "final", "nextSeries"].map(
					(on) => ({ kind: "bet", on }) as { kind: "bet"; on: "final" },
				),
				{ kind: "offerRenewal" },
			];
			expect([
				...pledges.map((pledge) => pledgeText(t, pledge)),
				pledgeText(t, { kind: "offerRenewal" }, "Faker"),
			]).toMatchSnapshot();
		},
	);

	it("has no name for a decision this build does not know", async () => {
		const { t } = await createI18n("es");
		expect(dilemmaName(t, "board-challenge")).toBe("El reto");
		expect(dilemmaName(t, "of-another-build")).toBe("");
	});

	it("warns of nothing if no objective changes", async () => {
		const { t } = await createI18n("es");
		const { options } = dilemmaText(
			t,
			{
				...{ situation: "wages-over-cap", text: 0, figures },
				options: [{ id: "move-money" }],
			},
			money,
		);
		expect(options).toEqual([
			{ id: "move-money", label: "Mover dinero", warning: null },
		]);
	});

	it.each(LOCALES)("names in %s only figures and places (X1)", (locale) => {
		const allowed = ["place", "asked", "wages", "wageCap"];
		const catalog = catalogs[locale] ?? {};
		for (const key of keysOf(catalog)) {
			const text = catalog[key] ?? "";
			// None names a person, so none says what one thinks or wants.
			for (const [, name] of text.matchAll(/\{\{\s*(\w+)/g))
				expect(allowed, key).toContain(name);
			expect(text, key).not.toMatch(/["«»“”·]/);
		}
	});
});
