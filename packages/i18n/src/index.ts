import i18next, { type i18n, type TFunction } from "i18next";
import { initReactI18next } from "react-i18next";
import en from "../locales/en.json" with { type: "json" };
import es from "../locales/es.json" with { type: "json" };

export { dilemmaName, dilemmaText, pledgeText } from "./dilemmas";
export { newsText, ratingText, returnText, stillInText } from "./news";

export const LOCALES = ["es", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const resources = {
	es: { translation: es },
	en: { translation: en },
} as const;

declare module "i18next" {
	interface CustomTypeOptions {
		defaultNS: "translation";
		keySeparator: false;
		resources: (typeof resources)["en"];
	}
}

/** The `t` of `useTranslation()`: the default namespace, no key prefix. */
export type Translate = TFunction;

/** Maps a system locale string (e.g. `app.getLocale()`) to a supported locale. */
export function resolveLocale(systemLocale: string): Locale {
	return systemLocale.toLowerCase().split(/[-_]/)[0] === "es" ? "es" : "en";
}

type StageNameKey = Extract<keyof typeof en, `competition.stage.${string}`>;
type SplitNameKey = Extract<keyof typeof en, `competition.split.${string}`>;

const isStageNameKey = (
	key: `competition.stage.${string}`,
): key is StageNameKey => Object.hasOwn(en, key);

/** Resolves the two display parts of a stage from season.overview. */
export function competitionStageName(
	t: (key: StageNameKey | SplitNameKey) => string,
	name:
		| { split?: "winter" | "spring" | "summer" | undefined; stage: string }
		| undefined,
	fallback: string,
) {
	const key = `competition.stage.${name?.stage}` as const;
	return {
		split: name?.split ? t(`competition.split.${name.split}`) : undefined,
		stage: isStageNameKey(key) ? t(key) : fallback,
	};
}

/** The leagues that Spanish names as masculine: «el CBLOL», a «campeonato». */
const MASCULINE: ReadonlySet<unknown> = new Set(["CBLOL"]);

/** `{{league, theLeague}}` and the like: a league with its Spanish article. */
const LEAGUE_FORMATS = {
	theLeague: ["el", "la"],
	startLeague: ["El", "La"],
	ofLeague: ["del", "de la"],
} as const;

/** Creates an initialised i18next instance; no detection, backends or persistence. */
export async function createI18n(systemLocale: string): Promise<i18n> {
	const instance = i18next.createInstance();
	await instance.use(initReactI18next).init({
		lng: resolveLocale(systemLocale),
		fallbackLng: "en",
		resources,
		keySeparator: false,
		interpolation: { escapeValue: false },
	});
	for (const [format, [masculine, feminine]] of Object.entries(LEAGUE_FORMATS))
		instance.services.formatter?.add(
			format,
			(name: unknown) =>
				`${MASCULINE.has(name) ? masculine : feminine} ${name}`,
		);
	return instance;
}
