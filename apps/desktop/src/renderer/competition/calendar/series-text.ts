import type { Translate } from "@rift-legends/i18n";
import {
	inSeriesOrder,
	type SeriesOrder,
	scoreText,
	seriesOrder,
} from "../../series-order";
import type { ScheduleSlot } from "../schedule-view";

// What the calendar says about a series (#593, #679): names, where it is
// played, its format, its place in the day and the label a screen reader
// hears, shared by the three views.

interface CalendarTeam {
	readonly name: string;
	/** The content's short name (HLE, T1), shown where room is tight. */
	readonly short?: string | undefined;
}

/** The stage of a series, and its split when it has one. */
export interface StageName {
	readonly split?: string | undefined;
	readonly stage: string;
}

export interface SeriesNames {
	team: (id: string) => CalendarTeam;
	competition: (id: string) => string;
	stage: (slot: ScheduleSlot) => StageName;
	/** Where a team not known yet comes from; empty when nothing says it. */
	origin: (slot: ScheduleSlot, index: 0 | 1, short: boolean) => string;
	/** The user's team, on the left of its series (#1499). */
	mine?: string | null | undefined;
}

/** The places of a series' teams from left to right. */
export const orderOf = (names: SeriesNames, slot: ScheduleSlot): SeriesOrder =>
	seriesOrder(slot.teams, names.mine);

export const isPlayed = (slot: ScheduleSlot) =>
	slot.status === "played" && slot.score !== undefined;

/** A team of a series: its name (or short name), or where it comes from. */
export function sideName(
	t: Translate,
	names: SeriesNames,
	slot: ScheduleSlot,
	index: 0 | 1,
	short: boolean,
) {
	const id = slot.teams[index];
	if (id) {
		const team = names.team(id);
		return short ? (team.short ?? team.name) : team.name;
	}
	return (
		names.origin(slot, index, short) || t("competition.schedule.toBeDecided")
	);
}

/** «Winter Split, Playoffs», or the stage alone. */
export const stageText = ({ split, stage }: StageName) =>
	split ? `${split}, ${stage}` : stage;

/** The round without its number among the others: «Semifinal», «Matchday 4». */
export function roundName(t: Translate, { round }: ScheduleSlot) {
	if (!round) return "";
	const { kind, n } = round;
	if (kind === "matchday") return t("competition.calendar.matchday", { n });
	if (kind === "tiebreaker") return t("competition.calendar.tiebreaker");
	return t(`competition.bracket.round.${kind === "swiss" ? "round" : kind}`, {
		n,
	});
}

/** The round, as the bracket names it: «Semifinal 1», «Upper round 1, series 2». */
export function roundText(t: Translate, slot: ScheduleSlot) {
	const name = roundName(t, slot);
	const { n, index } = slot.round ?? {};
	if (index === undefined) return name;
	return t(
		n === undefined
			? "competition.bracket.numbered"
			: "competition.bracket.numberedSeries",
		{ round: name, n: index },
	);
}

/** «Bo3», or nothing without a format. */
export const formatText = (t: Translate, slot: ScheduleSlot) =>
	slot.bestOf ? t("competition.bracket.bestOf", { n: slot.bestOf }) : "";

/** «Series 2 of 4» among the series of its competition that day. */
export const orderText = (t: Translate, slot: ScheduleSlot) =>
	t("competition.calendar.order", slot.order);

/** «2 – 1» once played, in the order of the teams on screen; else nothing. */
export const slotScore = (names: SeriesNames, slot: ScheduleSlot) => {
	if (!slot.score) return "";
	const [left, right] = inSeriesOrder(slot.score, slot.teams, names.mine);
	return scoreText(left, right);
};

/** A word that starts a sentence, inside one: «Semifinal 1» reads «semifinal 1». */
const inSentence = (text: string) =>
	text.charAt(0).toLocaleLowerCase() + text.slice(1);

/** Competition, stage and round in words: «MSI, Playoffs, semifinal 1». */
export function whereText(
	t: Translate,
	names: SeriesNames,
	slot: ScheduleSlot,
) {
	const round = roundText(t, slot);
	return [
		names.competition(slot.competition),
		stageText(names.stage(slot)),
		...(round ? [inSentence(round)] : []),
	].join(", ");
}

/**
 * The series in words: «MSI, Playoffs, semifinal 1, Bo5, series 2 of 4: T1 vs
 * Gen.G», and once played «Open series, …: T1 1 to 2 Gen.G».
 */
export function seriesLabel(
	t: Translate,
	names: SeriesNames,
	slot: ScheduleSlot,
) {
	const format = formatText(t, slot);
	const context = [
		whereText(t, names, slot),
		...(format ? [format] : []),
		inSentence(orderText(t, slot)),
	].join(", ");
	const [left, right] = orderOf(names, slot);
	const a = sideName(t, names, slot, left, false);
	const b = sideName(t, names, slot, right, false);
	return slot.score
		? t("competition.calendar.played", {
				where: context,
				a,
				b,
				scoreA: slot.score[left],
				scoreB: slot.score[right],
			})
		: t("competition.calendar.series", { where: context, a, b });
}

/** Series of one day that share competition, stage, round and format. */
export interface SeriesGroup {
	readonly key: string;
	readonly series: readonly ScheduleSlot[];
}

/** What a series shares with the others of its group. */
export const groupKey = (slot: ScheduleSlot) =>
	[
		slot.competition,
		slot.stage,
		slot.round?.kind,
		slot.round?.n,
		slot.bestOf,
	].join("/");

/** Groups the series of a day by competition and stage, in their order (#679). */
export function groupSeries(series: readonly ScheduleSlot[]): SeriesGroup[] {
	const groups = new Map<string, ScheduleSlot[]>();
	for (const slot of series) {
		const key = groupKey(slot);
		groups.set(key, [...(groups.get(key) ?? []), slot]);
	}
	return [...groups].map(([key, list]) => ({ key, series: list }));
}

/** The round of a group: «Semifinal 1» alone, «Semifinal» for several. */
export function groupRoundText(t: Translate, { series }: SeriesGroup) {
	const [first] = series;
	if (!first?.round) return "";
	return series.length === 1 ? roundText(t, first) : roundName(t, first);
}
