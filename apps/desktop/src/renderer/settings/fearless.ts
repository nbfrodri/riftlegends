import { storedSetting } from "./stored-setting";

/** The fearless modes a series or a tournament can use (plan 06). */
export const FEARLESS_MODES = ["hard", "soft", "off"] as const;
export type FearlessMode = (typeof FEARLESS_MODES)[number];

export const FEARLESS_STORAGE_KEY = "riftlegends.fearless";

/** Hard, as the decision log says (plan 06). */
export const defaultFearless: FearlessMode = "hard";

const parse = (value: unknown): FearlessMode | null =>
	FEARLESS_MODES.find((mode) => mode === value) ?? null;

/**
 * Settings > Match (plan 32, E4): the fearless mode each quick draft and
 * tournament starts with. Each can still pick another for itself.
 */
export const fearlessDefault = storedSetting(
	FEARLESS_STORAGE_KEY,
	parse,
	defaultFearless,
);
