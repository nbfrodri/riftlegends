import type { TFunction } from "i18next";
import type en from "../locales/en.json";

// The text of a decision of the career (plan 55, X1 to X3): what made it come,
// its options and what missing an objective can bring, filled only with figures.

type Asked = "final" | "top4" | "top6" | "playoffs" | "notLast";

/** What a question carries for its text, as `career.dilemma` tells it. */
interface DilemmaLine {
	readonly situation: string;
	/** Which of its three texts. */
	readonly text: number;
	readonly figures?:
		| {
				readonly place?: number;
				readonly asked?: Asked;
				readonly wages?: number;
				readonly wageCap?: number;
		  }
		| undefined;
	readonly options: readonly {
		readonly id: string;
		readonly miss?: "counts" | "trust" | "sacking" | undefined;
	}[];
}

interface DilemmaText {
	readonly name: string;
	readonly text: string;
	readonly options: readonly {
		readonly id: string;
		readonly label: string;
		/** What the user reads before choosing it, if an objective can be missed. */
		readonly warning: string | null;
	}[];
}

type DilemmaKey = Extract<keyof typeof en, `dilemma.${string}`>;

/** What was promised or bet, as the career tells it. */
export type DilemmaPledge =
	| { readonly kind: "place"; readonly target: Asked }
	| {
			readonly kind:
				| "noSignings"
				| "signStarter"
				| "wagesUnderCap"
				| "offerRenewal";
	  }
	| {
			readonly kind: "bet";
			readonly on: "qualify" | "final" | "nextSeries";
	  };

/** The name of a decision; nothing if this build has it no more. */
export const dilemmaName = (t: TFunction, situation: string) =>
	t(`dilemma.${situation}.name` as DilemmaKey, { defaultValue: "" });

/** «llegar a la final», «ofrecer la renovación a Faker». */
export function pledgeText(
	t: TFunction,
	pledge: DilemmaPledge,
	/** Whom it is about. */
	person?: string,
): string {
	switch (pledge.kind) {
		case "place":
			return t(`career.picker.target.${pledge.target}`);
		case "bet":
			return pledge.on === "final"
				? t("career.picker.target.final")
				: t(`career.decision.pledge.${pledge.on}`);
		case "offerRenewal":
			return person === undefined
				? t("career.decision.pledge.offerRenewal")
				: t("career.decision.pledge.offerRenewalTo", { person });
		default:
			return t(`career.decision.pledge.${pledge.kind}`);
	}
}

/** The name of a decision, its text and its options in the language of `t`. */
export function dilemmaText(
	t: TFunction,
	{ situation, text, figures = {}, options }: DilemmaLine,
	/** How the screen writes an amount. */
	money: (dollars: number) => string,
): DilemmaText {
	const { place, asked, wages, wageCap } = figures;
	const params = {
		...(place !== undefined && { place }),
		...(asked && { asked: t(`career.picker.target.${asked}`) }),
		...(wages !== undefined && { wages: money(wages) }),
		...(wageCap !== undefined && { wageCap: money(wageCap) }),
	};
	const part = (key: string | number) =>
		t(`dilemma.${situation}.${key}` as DilemmaKey, params);
	return {
		name: part("name"),
		text: part(text),
		options: options.map(({ id, miss }) => ({
			id,
			label: part(`option.${id}`),
			warning: miss ? t(`dilemma.miss.${miss}`) : null,
		})),
	};
}
