import type { DilemmaEffect, DilemmaOption } from "@rift-legends/contracts";
import { pledgeText } from "@rift-legends/i18n";
import { useTranslation } from "react-i18next";
import { withSign } from "../../fans/club-fans";
import { useMoney } from "../../money";
import { useCast } from "../news/news-data";

// What an answer gives and what it costs, in lines to draw (plan 55, §4): the
// figure is what is read first, and the words under it say of what.

export interface Stake {
	readonly key: string;
	readonly of: DilemmaEffect["kind"] | "pledge";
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

/** What each kind of money is for, until when and in which season. */
export function useEffectText() {
	const { t } = useTranslation();
	return ({
		kind,
		season,
		until,
	}: Pick<
		Exclude<DilemmaEffect, { kind: "target" }>,
		"kind" | "season" | "until"
	>) =>
		t(
			kind === "wageCap" && until
				? "career.decision.wageCap.until"
				: `career.decision.${kind}.${season}`,
		);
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
	const pledgeOf = usePledge();

	return (
		{ effects, later }: DilemmaOption,
		/** The objective it would change, and whom the question is about. */
		{ target, person }: { target?: string | undefined; person?: string } = {},
	): Stakes => {
		const lineOf = (effect: DilemmaEffect, key: string): Stake => ({
			...{ key, of: effect.kind, isGain: isGain(effect) },
			...(effect.kind === "target"
				? {
						figure: t(`career.decision.target.${effect.target}`),
						what: target
							? t("career.decision.objective.instead", { target })
							: t("career.decision.objective"),
					}
				: {
						figure: withSign(effect.amount, money(Math.abs(effect.amount))),
						what: what(effect),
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
					{ key: "pledge", of: "pledge", isGain: false, what: pledge },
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
