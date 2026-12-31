import type { NewsFigure, NewsItem } from "@rift-legends/contracts";
import { NEWS_TEMPLATES } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { expect, test } from "vitest";
import { storyKey, toneOf } from "../src/renderer/careers/news/kinds";
import { shortMoney } from "../src/renderer/money";
import { newsItem } from "./news-kit";

// The figure and the colour each kind of story is known by (#2255).

const plain = (text: string | null) => text?.replace(/[\u00a0\u202f]/g, " ");
const club = "forge";
const clubs = (left: number, out: number): NewsFigure => ({
	kind: "clubs",
	clubs: [
		...Array.from({ length: left }, (_, at) => ({
			...{ club: `in-${at}`, isOut: false },
		})),
		...Array.from({ length: out }, (_, at) => ({
			...{ club: `out-${at}`, isOut: true },
		})),
	],
});
const move = { kind: "move", from: "shoal", to: club };
const outcome = (how: string, amount?: number, kind = "transfers") => ({
	...{ kind: "outcome", outcome: how },
	amounts: amount ? [{ kind, season: "next", amount }] : [],
});

type Change = [NewsItem["class"], NewsItem["template"], object, object?];
const story = ([kind, template, values, figure = undefined]: Change) =>
	newsItem({
		...{ class: kind, template, values, figure: figure ?? null },
	});

const score = [3, 1];
const STORIES: [
	Change,
	string,
	string,
	string | null,
	string,
	string | null,
][] = [
	[["title", "titleMvp", { club, score }], "warn", "3–1", null, "3–1", null],
	[["title", "title", { club }], "warn", "Título", null, "Title", null],
	[["awards", "awards", {}], "warn", "MVP", null, "MVP", null],
	[
		["event", "eventFinalist", { club, score }],
		...(["warn", "3–1", null, "3–1", null] as const),
	],
	[
		["event", "eventDraw", { club, rival: "shoal" }, clubs(2, 0)],
		...(["muted", "1.ª", "ronda", "1st", "round"] as const),
	],
	[
		["event", "eventThrough", {}, clubs(8, 0)],
		...(["muted", "8", "pasan", "8", "through"] as const),
	],
	[
		["event", "eventThrough", {}, clubs(1, 0)],
		...(["muted", "1", "pasa", "1", "through"] as const),
	],
	[
		["event", "eventUnbeaten", {}, clubs(2, 0)],
		...(["muted", "2", "invictos", "2", "unbeaten"] as const),
	],
	[
		["event", "eventOut", {}, clubs(3, 5)],
		...(["muted", "3", "siguen", "3", "still in"] as const),
	],
	[
		["event", "eventOut", { clubs: ["a", "b"] }, clubs(0, 2)],
		...(["muted", "2", "fuera", "2", "out"] as const),
	],
	[
		["playoffs", "playoffsOut", { count: 5 }, clubs(5, 3)],
		...(["muted", "5", "siguen", "5", "still in"] as const),
	],
	[
		["playoffs", "playoffsFinal", { club }, clubs(2, 0)],
		...(["warn", "Final", null, "Final", null] as const),
	],
	[
		["qualified", "qualified", { clubs: ["a", "b"] }],
		...(["muted", "2", "plazas", "2", "places"] as const),
	],
	[
		["places", "places", { leagues: ["LCK", "LPL"] }],
		...(["muted", "+2", "plazas", "+2", "places"] as const),
	],
	[
		["regular", "regularAll", { club }],
		...(["text", "1.º", "de la liga", "1st", "in the league"] as const),
	],
	[
		["regular", "regularOut", { club, place: 7 }],
		...(["muted", "7.º", "de la liga", "7th", "in the league"] as const),
	],
	[
		["regular", "group", { club, stage: "middleGroup" }],
		...(["text", "1.º", "de la fase", "1st", "in the stage"] as const),
	],
	[
		["regular", "regularMissed", { club, place: 7, goal: "roadToMsi" }],
		...(["muted", "7.º", "de la liga", "7th", "in the league"] as const),
	],
	[
		["playoffs", "playoffsEnd", { clubs: ["a"] }, clubs(2, 1)],
		...(["muted", "2", "pasan", "2", "through"] as const),
	],
	[
		["playoffs", "playoffsEnd", { clubs: ["a"] }, clubs(0, 1)],
		...(["muted", "1", "fuera", "1", "out"] as const),
	],
	[
		["ranking", "ranking", { club }],
		...(["text", "1.º", "del mundo", "1st", "in the world"] as const),
	],
	[
		["streak", "streakWins", { club, count: 7 }],
		...(["good", "7", "victorias", "7", "wins"] as const),
	],
	[
		["streak", "streakLosses", { club, count: 5 }],
		...(["bad", "5", "derrotas", "5", "losses"] as const),
	],
	[
		["weekly", "weekly", { rating: 70 }],
		...(["text", "7,0", "de nota", "7.0", "rating"] as const),
	],
	[
		["upset", "upset", { club, percent: 10 }],
		...(["series-3", "10 %", "de ganar", "10%", "to win"] as const),
	],
	[
		["reunion", "reunion", { club, score: [1, 0] }, move],
		...(["series-4", "1–0", null, "1–0", null] as const),
	],
	[
		["transfer", "transfer", { club, fee: 1_460_000 }, move],
		...(["action", "1,46", "M$", "$1.46M", null] as const),
	],
	[
		["transfer", "expired", { club }, move],
		...(["action", "Libre", null, "Free", null] as const),
	],
	[
		["transfer", "coachFrom", { club }, move],
		...(["action", "Nuevo", "head coach", "New", "head coach"] as const),
	],
	[
		["balance", "balance", { club, spent: 9_380_000 }],
		...(["action", "9,38 M$", "mayor gasto", "$9.38M", "top spend"] as const),
	],
	[
		["youngster", "youngster", { club, age: 18 }],
		...(["series-4", "18", "años", "18", "years old"] as const),
	],
	[
		["popularity", "legend", { club }],
		...(["series-4", "Leyenda", null, "Legend", null] as const),
	],
	[
		["popularity", "star", { club }],
		...(["series-4", "Estrella", null, "Star", null] as const),
	],
	[
		["fans", "fansUp", { club, place: 2 }],
		...(["series-4", "2.ª", "afición", "2nd", "fan base"] as const),
	],
	[
		["manager", "managerRelieved", { club }],
		...(["good", "Nuevo", null, "New", null] as const),
	],
	[
		["manager", "youSacked", { club }],
		...(["bad", "Fuera", null, "Out", null] as const),
	],
	[
		["danger", "danger", { club }, { kind: "trust", club, share: 1_840 }],
		...(["bad", "18 %", "confianza", "18%", "trust"] as const),
	],
	[
		["decision", "decisionKept", { club }, outcome("kept", 260_000)],
		...([
			"good",
			"+0,26 M$",
			"para fichar",
			"+$0.26M",
			"for signings",
		] as const),
	],
	[
		["decision", "decisionLost", { club }, outcome("lost", -90_000, "wageCap")],
		...(["bad", "−0,09 M$", "para sueldos", "−$0.09M", "for wages"] as const),
	],
	[
		["decision", "decisionLost", { club }, outcome("lost")],
		...(["bad", "Perdida", null, "Lost", null] as const),
	],
	[
		["decision", "decisionLeft", { club }, outcome("void")],
		...(["muted", "Sin efecto", null, "No effect", null] as const),
	],
];

test.each(STORIES)("%j", async (change, tone, ...said) => {
	const item = story(change);
	expect(toneOf(item)).toBe(tone);
	const told = [];
	for (const locale of ["es-ES", "en-US"]) {
		const { t } = await createI18n(locale);
		const { figure, label } = storyKey(item, {
			t,
			language: locale,
			money: (dollars) => shortMoney(dollars, locale, "usd"),
		});
		told.push(plain(figure), plain(label) ?? null);
	}
	expect(told).toEqual(said);
});

test("every template has a figure to be known by", async () => {
	const { t } = await createI18n("es-ES");
	for (const [kind, templates] of Object.entries(NEWS_TEMPLATES))
		for (const template of templates) {
			const change = { class: kind, template, values: {}, figure: null };
			const { figure } = storyKey(newsItem(change), {
				...{ t, language: "es-ES", money: String },
			});
			expect(figure, template).toMatch(/\S/);
		}
});
