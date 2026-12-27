import {
	LOW_RELEVANCE,
	type PlayerAttribute,
	type PlayerStatLine,
	STAFF_AREAS,
	type StaffAttribute,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import {
	ATTRIBUTE_AREAS,
	areaAverage,
	SHORT_ATTRIBUTES,
} from "../../attribute-areas";
import type { DatabasePlayer } from "../database-filters";
import type { Member } from "../staff-table";
import {
	ESTIMATED_IN_CAREER,
	type ShownStat,
	STAT_GROUPS,
} from "../stat-format";
import type { StatSeason, useStatText } from "../stat-text";

// What a card tells of a person (#2002): attributes or stats by group, ready
// for the wheel, the lists beside it and the detail of each.

export interface CardItem {
	readonly key: string;
	/** Short, for the rim of the wheel. */
	readonly name: string;
	readonly full: string;
	/** What it does in the game, in a sentence. */
	readonly what: string;
	/** 0..100; `null` without anything to draw. */
	readonly value: number | null;
	/** As it reads: a stat has its own unit. */
	readonly figure: string;
	/** Of whoever is compared. */
	readonly series?: readonly {
		color: string;
		value: number | null;
		figure: string;
		detail: string;
		best: boolean;
	}[];
	readonly other?: number | null | undefined;
	readonly otherFigure?: string | undefined;
	/** The average of those of the same post. */
	readonly mean?: number | undefined;
	readonly meanFigure?: string | undefined;
	/** «7.º de 11 Mid», or why there is none. */
	readonly place?: string | undefined;
	readonly notes: readonly string[];
	/** Why it is an estimate. */
	readonly estimated?: string | undefined;
	/** The same, of the other's figure. */
	readonly otherEstimated?: string | undefined;
}

export interface CardGroup {
	readonly key: string;
	readonly name: string;
	/** The stats have none. */
	readonly average: number | null;
	readonly otherAverage?: number | undefined;
	readonly mean?: number | undefined;
	readonly place?: string | undefined;
	readonly items: readonly CardItem[];
}

type Values<K extends string> = Readonly<Record<K, number>>;

/** Those a person is measured against: who they are and their average. */
export interface Cohort<K extends string> {
	/** «Mid», «Head coach». */
	readonly who: string;
	/** «Media de los Mid de LCK». */
	readonly label: string;
	readonly mean: Values<K> | undefined;
	/** Everybody of them, the person included. */
	readonly people: readonly { readonly attributes: Values<K> }[];
}

interface Words<K extends string, A extends string> {
	readonly area: (area: A) => string;
	readonly full: (key: K) => string;
	readonly short: (key: K) => string;
	readonly what: (key: K) => string;
	readonly estimated: string;
	readonly notes: (key: K) => readonly string[];
}

/** Somebody's attributes, or an average, which has no estimates. */
interface Rated<K extends string> {
	readonly ranges?: Record<K, { min: number; max: number }> | undefined;
	readonly attributes: Values<K>;
	readonly estimated?: readonly string[] | undefined;
}

function attributeGroups<K extends string, A extends string>(
	person: Rated<K>,
	other: Rated<K> | undefined,
	cohort: Cohort<K>,
	areas: readonly (readonly [A, readonly K[]])[],
	words: Words<K, A>,
	t: Translate,
): CardGroup[] {
	const { mean, people, who } = cohort;
	const placeBy = (read: (attributes: Values<K>) => number) => {
		if (people.length < 2) return undefined;
		const own = read(person.attributes);
		const ahead = people.filter(({ attributes }) => read(attributes) > own);
		return t("card.place", {
			place: ahead.length + 1,
			total: people.length,
			who,
		});
	};
	const whyOf = (who: Rated<K> | undefined, key: K) =>
		who?.estimated?.includes(key) ? words.estimated : undefined;
	const show = (person: Rated<K>, key: K) => {
		const range = person.ranges?.[key];
		return range && range.min !== range.max
			? `${range.min}–${range.max}`
			: String(person.attributes[key]);
	};
	const item = (key: K): CardItem => ({
		key,
		name: words.short(key),
		full: words.full(key),
		what: words.what(key),
		value: person.attributes[key],
		figure: show(person, key),
		...(other && {
			other: other.attributes[key],
			otherFigure: show(other, key),
			otherEstimated: whyOf(other, key),
		}),
		...(mean && { mean: mean[key], meanFigure: String(mean[key]) }),
		place: placeBy((attributes) => attributes[key]),
		notes: words.notes(key),
		estimated: whyOf(person, key),
	});
	return areas.map(([area, keys]) => {
		const average = (attributes: Values<K>) => areaAverage(attributes, keys);
		return {
			key: area,
			name: words.area(area),
			average: average(person.attributes),
			otherAverage: other && average(other.attributes),
			mean: mean && average(mean),
			place: placeBy(average),
			items: keys.map(item),
		};
	});
}

const isShort = (
	key: PlayerAttribute,
): key is (typeof SHORT_ATTRIBUTES)[number] =>
	(SHORT_ATTRIBUTES as readonly PlayerAttribute[]).includes(key);

export function playerGroups(
	player: DatabasePlayer,
	other: Rated<PlayerAttribute> | undefined,
	cohort: Cohort<PlayerAttribute>,
	t: Translate,
) {
	const minor = new Set<PlayerAttribute>(LOW_RELEVANCE[player.role]);
	const full = (key: PlayerAttribute) => t(`draft.board.attr.${key}`);
	return attributeGroups(
		player,
		other,
		cohort,
		ATTRIBUTE_AREAS,
		{
			area: (area) => t(`draft.board.area.${area}`),
			full,
			short: (key) =>
				isShort(key) ? t(`draft.board.attrShort.${key}`) : full(key),
			what: (key) => t(`draft.board.attrHelp.${key}`),
			estimated: t("draft.board.estimatedWhy"),
			notes: (key) => (minor.has(key) ? [t("draft.board.lowRelevance")] : []),
		},
		t,
	);
}

const STAFF_AREA_LIST = Object.entries(STAFF_AREAS) as [
	keyof typeof STAFF_AREAS,
	readonly StaffAttribute[],
][];

export function staffGroups(
	member: Member,
	other: Rated<StaffAttribute> | undefined,
	cohort: Cohort<StaffAttribute>,
	t: Translate,
) {
	const name = (key: StaffAttribute) => t(`staff.attr.${key}`);
	return attributeGroups(
		member,
		other,
		cohort,
		STAFF_AREA_LIST,
		{
			area: (area) => t(`staff.area.${area}`),
			full: name,
			short: name,
			what: (key) => t(`staff.help.${key}`),
			estimated: t("staff.estimatedWhy"),
			notes: () => [],
		},
		t,
	);
}

/** The middle of a percentile: the median player of the cohort. */
const MEDIAN = 50;

/** The stats of a line, each as long as its percentile. */
export function statGroups(
	line: PlayerStatLine,
	other: PlayerStatLine | undefined,
	season: StatSeason,
	text: ReturnType<typeof useStatText>,
	t: Translate,
): CardGroup[] {
	const item = (stat: ShownStat): CardItem => {
		const figure = line.stats[stat];
		const estimated =
			season !== "previous" && ESTIMATED_IN_CAREER.has(stat)
				? t("stats.estimatedWhy")
				: undefined;
		const theirs = other?.stats[stat];
		return {
			key: stat,
			name: text.abbreviation(stat),
			full: text.name(stat),
			what: text.formula(stat),
			value: figure.percentile,
			figure: text.format(stat, figure.value),
			...(theirs && {
				other: theirs.percentile,
				otherFigure: text.format(stat, theirs.value),
				otherEstimated: estimated,
			}),
			...(figure.percentile !== null && { mean: MEDIAN }),
			place: text.rank(stat, figure, line) ?? undefined,
			notes: [
				...(stat === "soloKills"
					? [
							t("stats.perGame", {
								value: text.format(
									"soloKillsPerGame",
									line.stats.soloKillsPerGame.value,
								),
							}),
						]
					: []),
				text.sample(figure.sample),
			],
			estimated,
		};
	};
	return STAT_GROUPS.map(([group, stats]) => ({
		key: group,
		name: t(`stats.group.${group}`),
		average: null,
		items: stats.map(item),
	}));
}

/** Sentences as one text, each with its full stop. */
export const sentences = (parts: readonly (string | undefined | false)[]) =>
	parts
		.filter((part) => part !== undefined && part !== false && part !== "")
		.map((part) => `${part}`.replace(/\.?$/, "."))
		.join(" ");
