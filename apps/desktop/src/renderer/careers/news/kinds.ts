import type {
	NewsClass,
	NewsItem,
	NewsTemplate,
} from "@rift-legends/contracts";
import { ratingText, type Translate } from "@rift-legends/i18n";
import { percent } from "../board-trust";

// What each kind of story is known by at a glance (plan 22; #2255): its
// colour and its one figure. Both are the same in the cover and in a tile.

/** A colour token that dark ink is read on. */
export type Tone =
	| "text"
	| "muted"
	| "good"
	| "bad"
	| "warn"
	| "action"
	| "series-3"
	| "series-4";

export const TONES: Readonly<Record<Tone, string>> = {
	text: "bg-text",
	muted: "bg-muted",
	good: "bg-good",
	bad: "bg-bad",
	warn: "bg-warn",
	action: "bg-action",
	"series-3": "bg-series-3",
	"series-4": "bg-series-4",
};

const TONE_OF: Readonly<Record<NewsClass, Tone>> = {
	...{ title: "warn", awards: "warn" },
	...{ event: "muted", qualified: "muted", playoffs: "muted", places: "muted" },
	...{ regular: "text", weekly: "text", ranking: "text" },
	...{ transfer: "action", balance: "action" },
	...{ reunion: "series-4", youngster: "series-4" },
	...{ popularity: "series-4", fans: "series-4" },
	...{ upset: "series-3", streak: "good", manager: "good", danger: "bad" },
	decision: "muted",
};
/** Of the templates that are not like the rest of their class. */
const TONE_BY_TEMPLATE: Partial<Record<NewsTemplate, Tone>> = {
	...{ eventFinalist: "warn", playoffsFinal: "warn", regularOut: "muted" },
	regularMissed: "muted",
	...{ streakLosses: "bad", youSacked: "bad" },
	...{ managerSacked: "bad", managerGone: "bad" },
	...{ decisionKept: "good", decisionWon: "good" },
	...{ decisionBroken: "bad", decisionLost: "bad" },
};

export const toneOf = ({ class: kind, template }: NewsItem): Tone =>
	TONE_BY_TEMPLATE[template] ?? TONE_OF[kind];

export interface StoryKey {
	readonly figure: string;
	/** What the figure counts, unless it says it itself. */
	readonly label: string | null;
	/** How it is told where the detail that explains it is not seen. */
	readonly unexplained?: StoryKey;
}
interface Words {
	readonly t: Translate;
	readonly language: string;
	/** «1,46 M$». */
	readonly money: (dollars: number) => string;
}

const alone = (figure: string): StoryKey => ({ figure, label: null });
const scoreOf = ({ values: { score } }: NewsItem) => score?.join("–");

/** «1,46» of «M$»; a figure with its currency before it is not split. */
function feeKey(dollars: number, { t, money }: Words): StoryKey {
	const whole = money(dollars);
	const [figure = "", label = null] = whole.split(/\s(?=M)/);
	const unexplained = { figure: whole, label: t("career.news.key.fee") };
	return { figure, label, unexplained };
}

const finish = (place: number, t: Translate) =>
	t("career.fans.finish", { count: place, ordinal: true });

/** How many of the clubs drawn go on. */
const stillIn = ({ figure, values }: NewsItem) =>
	figure?.kind === "clubs"
		? figure.clubs.filter(({ isOut }) => !isOut).length
		: (values.count ?? values.clubs?.length ?? 0);

function eventKey(item: NewsItem, { t }: Words): StoryKey {
	const count = stillIn(item);
	const counted = (label: "stillIn" | "through" | "unbeaten") => ({
		figure: String(count),
		label: t(`career.news.key.${label}`, { count }),
	});
	const fallen = {
		figure: String(item.values.clubs?.length ?? 0),
		label: t("career.news.key.fall"),
	};
	switch (item.template) {
		case "eventFinalist":
			return alone(scoreOf(item) ?? t("career.news.key.final"));
		case "eventDraw":
			return {
				figure: t("career.fans.place", { count: 1, ordinal: true }),
				label: t("career.news.key.round"),
			};
		case "eventThrough":
			return counted("through");
		case "eventUnbeaten":
			return counted("unbeaten");
		case "playoffsEnd":
			// Nobody has more to play: who made it, or else who did not.
			return count > 0 ? counted("through") : fallen;
		default:
			// An event that is over has nobody still in.
			return count > 0 ? counted("stillIn") : fallen;
	}
}

function moveKey(item: NewsItem, words: Words): StoryKey {
	const { t } = words;
	const { fee } = item.values;
	if (item.template.startsWith("coach"))
		return {
			figure: t("career.news.key.new"),
			label: t("career.news.key.headCoach"),
		};
	return fee ? feeKey(fee, words) : alone(t("career.news.key.free"));
}

function decisionKey({ figure }: NewsItem, words: Words): StoryKey {
	const end = figure?.kind === "outcome" ? figure : undefined;
	const [first] = end?.amounts ?? [];
	if (!first?.amount)
		return alone(words.t(`career.news.key.${end?.outcome ?? "void"}`));
	const { amount, kind } = first;
	return {
		figure: `${amount < 0 ? "−" : "+"}${words.money(Math.abs(amount))}`,
		label: words.t(`career.decision.pending.${kind}`),
	};
}

/** «2 plazas», with a sign those that are won. */
const placesKey = (count: number, t: Translate, sign = ""): StoryKey => ({
	figure: `${sign}${count}`,
	label: t("career.news.key.places", { count }),
});

const KEY_OF: Readonly<
	Record<NewsClass, (item: NewsItem, words: Words) => StoryKey>
> = {
	title: (item, { t }) => alone(scoreOf(item) ?? t("career.news.key.title")),
	awards: (_, { t }) => alone(t("career.news.mvp")),
	event: eventKey,
	qualified: ({ figure, values }, { t }) =>
		placesKey(
			figure?.kind === "places"
				? figure.leagues.length
				: (values.clubs?.length ?? 1),
			t,
		),
	places: ({ values }, { t }) => placesKey(values.leagues?.length ?? 1, t, "+"),
	regular: ({ values }, { t }) => ({
		figure: finish(values.place ?? 1, t),
		label: t(`career.news.key.${values.stage ? "ofStage" : "ofLeague"}`),
	}),
	ranking: (_, { t }) => ({
		figure: finish(1, t),
		label: t("career.news.key.ofWorld"),
	}),
	playoffs: (item, words) =>
		item.template === "playoffsFinal"
			? alone(words.t("career.news.key.final"))
			: eventKey(item, words),
	streak: ({ template, values }, { t }) => ({
		figure: String(values.count ?? 0),
		label: t(
			`career.news.key.${template === "streakLosses" ? "losses" : "wins"}`,
		),
	}),
	weekly: ({ values }, { t, language }) => ({
		figure: ratingText(values.rating ?? 0, language),
		label: t("career.news.key.rating"),
	}),
	// Of the club that spent the most, not of the whole league.
	balance: ({ values }, { t, money }) => ({
		figure: money(values.spent ?? 0),
		label: t("career.news.key.topSpend"),
	}),
	reunion: (item, { t }) => alone(scoreOf(item) ?? t("career.news.key.new")),
	youngster: ({ values: { age } }, { t }) =>
		age === undefined
			? alone(t("career.news.key.young"))
			: {
					figure: String(age),
					label: t("career.news.key.age", { count: age }),
				},
	transfer: moveKey,
	manager: (item, { t }) =>
		alone(t(`career.news.key.${toneOf(item) === "bad" ? "out" : "new"}`)),
	upset: ({ values, figure }, { t }) => ({
		figure: t("career.trust.percent", {
			percent:
				values.percent ??
				percent(figure?.kind === "series" ? figure.chance : 0),
		}),
		label: t("career.news.key.win"),
	}),
	fans: ({ values }, { t }) => ({
		figure: t("career.fans.place", {
			count: values.place ?? 1,
			ordinal: true,
		}),
		label: t("career.news.key.fans"),
	}),
	popularity: ({ template }, { t }) =>
		alone(t(`career.news.key.${template === "legend" ? "legend" : "star"}`)),
	danger: ({ figure }, { t }) => ({
		figure: t("career.trust.percent", {
			percent: percent(figure?.kind === "trust" ? figure.share : 0),
		}),
		label: t("career.news.key.trust"),
	}),
	decision: decisionKey,
};

/** The one figure of a story. */
export const storyKey = (item: NewsItem, words: Words): StoryKey =>
	KEY_OF[item.class](item, words);
