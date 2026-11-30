import { LOCALES, type Locale } from "@rift-legends/i18n";
import { storedSetting } from "./settings/stored-setting";

export const LANGUAGE_STORAGE_KEY = "riftlegends.language";

export const isLocale = (value: unknown): value is Locale =>
	LOCALES.some((locale) => locale === value);

// Without a stored choice, the system locale decides.
const language = storedSetting<Locale | null>(
	LANGUAGE_STORAGE_KEY,
	(value) => (isLocale(value) ? value : null),
	null,
);

/** The stored language choice wins over the system locale. */
export async function initialLocale(
	systemLocale: () => Promise<string>,
): Promise<string> {
	const stored = language.get({ reload: true });
	if (stored) return stored;

	try {
		return await systemLocale();
	} catch {
		return "en";
	}
}

export function storeLanguage(value: Locale): void {
	language.set(value);
}
