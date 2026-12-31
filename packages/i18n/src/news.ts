import type { TFunction } from "i18next";
import type en from "../locales/en.json";
import { type DilemmaPledge, dilemmaName, pledgeText } from "./dilemmas";

// The text of a news item of the career (plan 22, N4 and N5): the headline of
// its template and variant and the line under it, filled only with the names and figures it carries.

/** What a news item carries for its text, as `career.news` tells it. */
interface NewsLine {
	readonly template: string;
	readonly variant: number;
	readonly values: {
		readonly club?: string | undefined;
		readonly rival?: string | undefined;
		readonly player?: string | undefined;
		readonly staff?: string | undefined;
		readonly manager?: { readonly nick: string } | undefined;
		readonly hired?: { readonly nick: string } | undefined;
		readonly competition?: string | undefined;
		readonly split?: string | undefined;
		readonly stage?: string | undefined;
		readonly goal?: string | undefined;
		readonly players?: readonly string[] | undefined;
		readonly leagues?: readonly string[] | undefined;
		readonly clubs?: readonly string[] | undefined;
		readonly count?: number | undefined;
		readonly place?: number | undefined;
		readonly percent?: number | undefined;
		readonly fee?: number | undefined;
		readonly spent?: number | undefined;
		/** In tenths of a point. */
		readonly rating?: number | undefined;
		readonly age?: number | undefined;
		readonly score?: readonly [number, number] | undefined;
		/** The situation of a decision, and what was promised or bet in it. */
		readonly decision?: string | undefined;
		readonly pledge?: DilemmaPledge | undefined;
	};
}

/** How the screen names what the item only gives by id. */
interface NewsNames {
	readonly team: (id: string) => string;
	readonly player: (id: string) => string;
	readonly staff: (id: string) => string;
	readonly competition: (id: string) => string;
	readonly money: (dollars: number) => string;
}

type NewsKey = Extract<keyof typeof en, `news.${string}`>;
type Params = Record<string, string | number>;

/** A rating in tenths of a point, always with its decimal. */
export const ratingText = (tenths: number, locale: string) =>
	new Intl.NumberFormat(locale, {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
	}).format(tenths / 10);

const personOf = ({ player, staff }: NewsLine["values"], names: NewsNames) =>
	player ? names.player(player) : staff && names.staff(staff);

const INTERNATIONALS = ["worlds", "msi", "first-stand"] as const;

/**
 * A competition inside a text: its `name` with the article, which only the
 * leagues always have, or what is `of` it.
 */
const competitionText = (
	t: TFunction,
	form: "name" | "of",
	id: string,
	names: Pick<NewsNames, "competition">,
) => {
	const cup = INTERNATIONALS.find((known) => known === id);
	return cup
		? t(`news.${form}.${cup}`)
		: t(`news.${form}.league`, { competition: names.competition(id) });
};

/** What was played, in each form that a text may need. */
function playedIn(
	t: TFunction,
	{ competition, split, stage, goal, leagues }: NewsLine["values"],
	names: NewsNames,
) {
	const league = leagues?.[0];
	const stageName = (id: string) =>
		t(`competition.stage.${id}` as "competition.stage.swiss");
	return {
		stage: stage && stageName(stage),
		goal: goal && stageName(goal),
		league: league && names.competition(league),
		ofLeague: league && competitionText(t, "of", league, names),
		competition: competition && competitionText(t, "name", competition, names),
		of: competition && competitionText(t, "of", competition, names),
		name: competition && names.competition(competition),
		split:
			split && t(`competition.split.${split}` as "competition.split.winter"),
	};
}

/** What there is of `given`, as i18next takes it. */
function paramsOf(given: Record<string, string | number | undefined>) {
	const params: Params = {};
	for (const [name, value] of Object.entries(given))
		if (value !== undefined) params[name] = value;
	return params;
}

/**
 * The parts of a text that depend on what a split decides and on its table:
 * what someone is out of, who misses it and how the user's club ends.
 */
function partsOf(t: TFunction, given: Params): Params {
	const what = given.goal ? "goal" : given.split ? "split" : "playoffs";
	const phases = given.competition
		? {
				phase: t(`news.phase.${what}`, given),
				fromPhase: t(`news.fromPhase.${what}`, given),
			}
		: {};
	const all = { ...given, ...phases };
	const isMissed = given.goal ? "goal" : "phase";
	return {
		...phases,
		missed: t(`news.missed.${isMissed}`, {
			...all,
			count: Number(given.count ?? 0),
		}),
		finish: t(`news.finish.${given.stage ? "stage" : "table"}`, all),
	};
}

/** «Siguen T1 y Gen.G», of the clubs drawn, for who cannot see which are dim. */
export function stillInText(
	t: TFunction,
	clubs: readonly { readonly club: string; readonly isOut: boolean }[],
	names: Pick<NewsNames, "team">,
	locale: string,
) {
	const left = clubs.filter(({ isOut }) => !isOut);
	return t("career.news.stillIn", {
		clubs: listOf(
			left.map(({ club }) => names.team(club)),
			locale,
		),
		count: left.length,
	});
}

const listOf = (items: readonly string[], locale: string) =>
	new Intl.ListFormat(locale, { type: "conjunction" }).format(items);

/**
 * The headline of an item and the line under it, if it has one, in `locale`,
 * the language of `t`.
 */
export function newsText(
	t: TFunction,
	{ template, variant, values }: NewsLine,
	names: NewsNames,
	locale: string,
): { title: string; detail: string | null } {
	const list = (items: readonly string[]) => listOf(items, locale);
	const competition = (id: string) => competitionText(t, "name", id, names);
	const { club, rival, manager, hired, clubs, count } = values;
	const { players, leagues, place, percent, fee, spent, rating, age, score } =
		values;
	const { decision, pledge } = values;
	const person = personOf(values, names);
	const given = paramsOf({
		club: club && names.team(club),
		rival: rival && names.team(rival),
		person,
		manager: manager?.nick,
		hired: hired?.nick,
		...playedIn(t, values, names),
		pair: club && rival && list([club, rival].map(names.team)),
		clubs: clubs && list(clubs.map(names.team)),
		// i18next picks «queda» or «quedan» by `count`: how many it names.
		count: clubs?.length,
		number: count,
		players: players && list(players.map(names.player)),
		leagues: leagues && list(leagues.map(competition)),
		place,
		percent,
		score: score?.join("–"),
		fee: fee === undefined ? undefined : names.money(fee),
		decision: decision && dilemmaName(t, decision),
		pledge: pledge && pledgeText(t, pledge, person),
		spent: spent === undefined ? undefined : names.money(spent),
		rating: rating === undefined ? undefined : ratingText(rating, locale),
		age,
	});
	const params = { ...given, ...partsOf(t, given) };
	const text = (part: string | number) =>
		t(`news.${template}.${part}` as NewsKey, { ...params, defaultValue: "" });
	return { title: text(variant), detail: text("detail") || null };
}

/** «Vuelve el MSI el 25 de junio», of the first competition played again. */
export function returnText(
	t: TFunction,
	id: string,
	date: string,
	names: Pick<NewsNames, "competition">,
) {
	const competition = competitionText(t, "name", id, names);
	const text = t("career.news.returns", { competition, date });
	return text.charAt(0).toUpperCase() + text.slice(1);
}
