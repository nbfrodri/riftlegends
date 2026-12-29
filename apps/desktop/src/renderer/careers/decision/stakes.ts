import type {
	DilemmaEffect,
	DilemmaOption,
	OpenDilemma,
} from "@rift-legends/contracts";
import { pledgeText } from "@rift-legends/i18n";
import { useTranslation } from "react-i18next";
import { dayDate } from "../../competition/names";
import { withSign } from "../../fans/club-fans";
import { isBefore } from "../../market/window-text";
import { useMoney } from "../../money";
import { useGameDate, useSeasonYear } from "../career-session";
import { useCast } from "../news/news-data";
import { verdictName } from "../objective-text";

// What an answer gives and what it costs, in lines to draw (plan 55, §4): the
// figure is what is read first, and the words under it say of what.

export interface Stake {
	readonly key: string;
	readonly of: DilemmaEffect["kind"] | "pledge" | "withdrawn";
	readonly isGain: boolean;
	/** «+208.000 $», «Top 4»; none in what is only promised. */
	readonly figure?: string;
	readonly what: string;
	/** What it depends on: «Si cumples». */
	readonly when?: string;
	/** The chance of it, from 0 to 10,000. */
	readonly chance?: number;
}
export interface Stakes {
	/** What is promised or bet, over both its ends. */
	readonly pledge: string | null;
	/** The chance of a bet, from 0 to 10,000. */
	readonly odds: number | null;
	readonly lines: readonly Stake[];
}

const isGain = (effect: DilemmaEffect) =>
	effect.kind === "target" ? !effect.harder : effect.amount > 0;

type Money = Pick<
	Exclude<DilemmaEffect, { kind: "target" }>,
	"kind" | "season" | "until"
>;

/** A decision that is over is read at any time: it names years and splits. */
interface Over {
	/** The season it was answered in. */
	readonly year: number;
	/** The id of the split it was about. */
	readonly objective: string | undefined;
}

/** What each kind of money is for, until when and in which season. */
export function useEffectText() {
	const { t } = useTranslation();
	return ({ kind, season, until }: Money, answered?: number) => {
		const isRaise = kind === "wageCap" && until !== undefined;
		if (answered === undefined)
			return t(
				isRaise
					? "career.decision.wageCap.until"
					: `career.decision.${kind}.${season}`,
			);
		const year = season === "this" ? answered : answered + 1;
		return t(
			isRaise
				? "career.decision.wageCap.untilYear"
				: `career.decision.${kind}.year`,
			{ year },
		);
	};
}

/** What the objective an answer sets is of, instead of the one of today. */
function useObjectiveText() {
	const { t } = useTranslation();
	return (target: string | undefined, over: Over | undefined) => {
		if (over?.objective !== undefined)
			return t("career.decision.objective.of", {
				split: verdictName(t, over.objective),
			});
		return target
			? t("career.decision.objective.instead", { target })
			: t("career.decision.objective");
	};
}

type OpenOption = OpenDilemma["options"][number];

/** The word of signing nobody: until when, and the offers it takes back. */
function useWordLines() {
	const { t, i18n } = useTranslation();
	const season = useSeasonYear() ?? 0;
	const today = useGameDate();
	return (
		what: string,
		{ closes, withdraws }: Pick<OpenOption, "closes" | "withdraws">,
	): Stake[] => {
		const hasDate = closes !== undefined && !isBefore(season, closes, today);
		return [
			{
				...{ key: "pledge", of: "pledge", isGain: false, what },
				when: hasDate
					? t("career.decision.until.windowDay", {
							date: dayDate(season, closes, i18n.language),
						})
					: t("career.decision.until.windowClose"),
			},
			...(withdraws === undefined
				? []
				: [
						{
							...{ key: "withdrawn", of: "withdrawn" as const, isGain: false },
							what: t("career.decision.withdraws", { count: withdraws }),
						},
					]),
		];
	};
}

/** «Prometes llegar a la final», with the name of whom it is about. */
export function usePledge() {
	const { t } = useTranslation();
	const { nameOf } = useCast();
	return (
		on: NonNullable<DilemmaOption["later"]>["on"],
		person: string | undefined,
	) => pledgeText(t, on, person === undefined ? undefined : nameOf(person));
}

export function useStakes() {
	const { t } = useTranslation();
	const { money } = useMoney();
	const what = useEffectText();
	const objectiveText = useObjectiveText();
	const pledgeOf = usePledge();
	const wordLines = useWordLines();

	return (
		{
			effects,
			later,
			...word
		}: DilemmaOption & Pick<OpenOption, "closes" | "withdraws">,
		/** The objective it would change, and whom the question is about. */
		{
			target,
			person,
			closed,
		}: { target?: string | undefined; person?: string; closed?: Over } = {},
	): Stakes => {
		const lineOf = (effect: DilemmaEffect, key: string): Stake => ({
			...{ key, of: effect.kind, isGain: isGain(effect) },
			...(effect.kind === "target"
				? {
						figure: t(`career.decision.target.${effect.target}`),
						what: objectiveText(target, closed),
					}
				: {
						figure: withSign(effect.amount, money(Math.abs(effect.amount))),
						what: what(effect, closed?.year),
					}),
		});
		const now = effects.map((effect, at) => lineOf(effect, `now-${at}`));
		if (!later) return { pledge: null, odds: null, lines: now };

		const { on, kept, broken } = later;
		const isBet = on.kind === "bet";
		const pledge = t(
			isBet ? "career.decision.bet" : "career.decision.promise",
			{
				pledge: pledgeOf(on, person),
			},
		);
		// A promise that moves nothing by itself is what the answer costs.
		if (!kept.length && !broken.length)
			return {
				...{ pledge: null, odds: null },
				lines: [
					...now,
					...(closed
						? [
								{
									...{ key: "pledge", of: "pledge" as const },
									...{ isGain: false, what: pledge },
								},
							]
						: wordLines(pledge, word)),
				],
			};
		const end = (
			ending: readonly DilemmaEffect[],
			name: "kept" | "broken",
			chance: number | null,
		) =>
			ending.map((effect, at) => ({
				...lineOf(effect, `${name}-${at}`),
				when: t(
					`career.decision.if.${isBet ? (name === "kept" ? "won" : "lost") : name}`,
				),
				...(chance !== null && at === 0 && { chance }),
			}));
		const odds = isBet ? on.odds : null;
		return {
			...{ pledge, odds },
			lines: [
				...now,
				...end(kept, "kept", odds),
				...end(broken, "broken", odds === null ? null : 10_000 - odds),
			],
		};
	};
}
