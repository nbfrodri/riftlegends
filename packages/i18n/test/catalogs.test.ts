import { describe, expect, it } from "vitest";
import { PLAYER_NATURES } from "../../contracts/draft/player-natures";
import { MATCH_CAUSE_KEYS } from "../../core/match/cause-keys";
import { IDENTITY_IDS } from "../../core/match/composition/identities";
import { PLAYS } from "../../core/match/composition/plans";
import en from "../locales/en.json" with { type: "json" };
import es from "../locales/es.json" with { type: "json" };
import { competitionStageName, createI18n } from "../src/index";

describe("catalogs", () => {
	it("have the same key set in ES and EN", () => {
		expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
	});

	it("have no empty values", () => {
		for (const catalog of [es, en]) {
			for (const [key, value] of Object.entries(catalog)) {
				expect(value.trim(), key).not.toBe("");
			}
		}
	});

	it("never interpolate {{context}}: i18next reserves it, and its types blow up tsc", () => {
		for (const catalog of [es, en]) {
			for (const [key, value] of Object.entries(catalog)) {
				expect(value, key).not.toMatch(/\{\{\s*context\b/);
			}
		}
	});

	it("name the positions with competitive jargon in both languages", () => {
		const roles = ["top", "jungle", "mid", "bot", "support"] as const;
		const labels = (catalog: Record<string, string>) =>
			roles.map((role) => catalog[`market.role.${role}`]);
		expect(labels(es)).toEqual(["Top", "Jungla", "Mid", "ADC", "Support"]);
		expect(labels(en)).toEqual(["Top", "Jungle", "Mid", "ADC", "Support"]);
	});

	it("name Smite «Aplastar» in Spanish everywhere, never «Castigo» (#875)", () => {
		expect(es["draft.match.faceToFace.spell.smite"]).toBe("Aplastar");
		for (const [key, value] of Object.entries(es)) {
			expect(value, key).not.toMatch(/castigo/i);
		}
	});
});

it.each([
	["es", "Play-in, ronda 1, serie 1", "Fase eliminatoria"],
	["en", "Play-in, round 1, series 1", "Knockout stage"],
])(
	"resolves separate competition stage labels in %s",
	async (locale, playIn, knockout) => {
		const { t } = await createI18n(locale);
		expect(
			competitionStageName(
				t,
				{ split: "winter", stage: "playInRound1Match1" },
				"Fallback",
			),
		).toEqual({ split: "Winter Split", stage: playIn });
		expect(competitionStageName(t, { stage: "knockout" }, "Fallback")).toEqual({
			split: undefined,
			stage: knockout,
		});
		expect(competitionStageName(t, undefined, "Fallback")).toEqual({
			split: undefined,
			stage: "Fallback",
		});
		expect(competitionStageName(t, { stage: "custom" }, "Fallback")).toEqual({
			split: undefined,
			stage: "Fallback",
		});
	},
);

const causeCatalogs: Record<"es" | "en", Record<string, string>> = { es, en };

it.each(["es", "en"] as const)(
	"translates every match cause in the %s event feed",
	(locale) => {
		const catalog = causeCatalogs[locale];
		const missing = MATCH_CAUSE_KEYS.filter(
			(key) => !catalog[`draft.match.cause.${key}`]?.trim(),
		);
		expect(missing).toEqual([]);
	},
);

it.each(["es", "en"] as const)(
	"gives every match cause a short tag in the %s event feed (#1014)",
	(locale) => {
		const catalog = causeCatalogs[locale];
		const missing = MATCH_CAUSE_KEYS.filter(
			(key) => !catalog[`draft.match.causeTag.${key}`]?.trim(),
		);
		expect(missing).toEqual([]);
		const long = MATCH_CAUSE_KEYS.filter(
			(key) => (catalog[`draft.match.causeTag.${key}`] ?? "").length > 16,
		);
		expect(long).toEqual([]);
	},
);

it.each(["es", "en"] as const)(
	"names every identity and play of a game plan in %s (#355)",
	(locale) => {
		const catalog = causeCatalogs[locale];
		const missing = [
			...IDENTITY_IDS.map((id) => `draft.plan.composition.identity.${id}`),
			...PLAYS.map((play) => `draft.plan.composition.play.${play}`),
		].filter((key) => !catalog[key]?.trim());
		expect(missing).toEqual([]);
	},
);

it("phrase every match cause in the game result too", () => {
	// The live feed lists every cause the simulation gives; the result's
	// decisive disputes must phrase the same ones instead of showing the id.
	for (const catalog of [es, en]) {
		const missing = Object.keys(catalog)
			.filter((key) => key.startsWith("draft.match.cause."))
			.map((key) => key.replace("draft.match.cause.", "draft.result.cause."))
			.filter((key) => !Object.hasOwn(catalog, key));
		expect(missing).toEqual([]);
	}
});

it("writes the tournament texts without the middle-dot separator", () => {
	for (const catalog of [es, en]) {
		const dotted = Object.entries(catalog)
			.filter(
				([key, value]) => key.startsWith("tournament.") && value.includes("·"),
			)
			.map(([key]) => key);
		expect(dotted).toEqual([]);
	}
});

it("names multikills with the competitive jargon in both languages", () => {
	// User, 02-12: «Double kill», «Triple kill», «Quadra kill» and «Pentakill»,
	// as the broadcasts say, like the positions (#114).
	const multikills = (catalog: Record<string, string>) =>
		Object.fromEntries(
			Object.entries(catalog).filter(
				([key]) =>
					key.startsWith("draft.match.multikill.") ||
					key.startsWith("draft.result.multikillShort."),
			),
		);
	expect(multikills(es)).toEqual(multikills(en));
});

it.each([
	["es", es],
	["en", en],
] as const)(
	"names every player nature in %s and says what it is and what it gives up (plan 40)",
	(_, catalog: Record<string, string>) => {
		const missing = PLAYER_NATURES.flatMap((nature) =>
			["name", "what", "tradeoff"]
				.map((part) => `player.nature.${nature}.${part}`)
				.filter((key) => !catalog[key]?.trim()),
		);
		expect(missing).toEqual([]);
	},
);

// The attributes that no module of `core/match` reads yet (audit P10, #1786).
// Their tooltip may not promise an effect in the match without saying it does
// not count yet; when one gets its effect, it leaves this list in that PR.
const UNREAD_BY_THE_MATCH = ["teamwork", "workEthic"] as const;
const NOT_COUNTING = {
	es: /\bno cuenta en las? (partidas?)\b/i,
	en: /\bdoes not count in (the match|games)\b/i,
} as const;

it.each([
	["es", es],
	["en", en],
] as const)(
	"marks the tooltip of an attribute the match does not read yet as not counting in %s (#1786)",
	(language, catalog: Record<string, string>) => {
		const unmarked = UNREAD_BY_THE_MATCH.filter(
			(attribute) =>
				!NOT_COUNTING[language].test(
					catalog[`draft.board.attrHelp.${attribute}`] ?? "",
				),
		);
		expect(unmarked).toEqual([]);
	},
);

// Every league is feminine in Spanish («la LEC») but for the CBLOL, a
// «campeonato» (#2234).
const LEAGUE_NAMES = {
	LCK: "la",
	LPL: "la",
	LEC: "la",
	LCS: "la",
	LCP: "la",
	CBLOL: "el",
	"Liga Rift": "la",
} as const;
const withLeague = Object.entries(es).filter(([, text]) =>
	/\{\{\s*(league|competition)\b[^}]*league\s*\}\}/i.test(text),
);

it("never write in Spanish the article of a league by hand (#2234)", () => {
	const byHand = Object.entries(es).filter(([, text]) =>
		/\b(la|el|del) \{\{\s*(league|competition)\b/i.test(text),
	);
	expect(byHand).toEqual([]);
	expect(withLeague.length).toBeGreaterThan(15);
});

it.each(Object.entries(LEAGUE_NAMES))(
	"names the %s with «%s» in every Spanish text (#2234)",
	async (name, article) => {
		const { t } = await createI18n("es");
		const [good, bad] =
			article === "el"
				? [`(del|el|El) ${name}`, `\\b(la|La|de el) ${name}`]
				: [`(la|La) ${name}`, `\\b(el|El|del) ${name}`];
		for (const [key] of withLeague) {
			const text = t(
				key as "history.best",
				{
					league: name,
					competition: name,
				} as never,
			);
			expect(text, key).toMatch(new RegExp(good));
			expect(text, key).not.toMatch(new RegExp(bad));
		}
	},
);
