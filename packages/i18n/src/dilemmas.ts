import type { TFunction } from "i18next";
import type en from "../locales/en.json";

// The text of a decision of the career (plan 55, X1 to X3): what made it come,
// its options and what missing an objective can bring, filled only with figures.

type Asked = "final" | "top4" | "playoffs" | "notLast";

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
