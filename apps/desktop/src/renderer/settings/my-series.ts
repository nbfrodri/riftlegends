import { storedSetting } from "./stored-setting";

/** What the advance does when the user's series comes up (plan 32, E5). */
export const MY_SERIES_MODES = ["stop", "simulate"] as const;
export type MySeriesMode = (typeof MY_SERIES_MODES)[number];

export const MY_SERIES_STORAGE_KEY = "riftlegends.mySeries";

/** Stop, as the advance did before the setting existed. */
export const defaultMySeries: MySeriesMode = "stop";

const parse = (value: unknown): MySeriesMode | null =>
	MY_SERIES_MODES.find((mode) => mode === value) ?? null;

/**
 * Settings > Match (plan 32, E5): «Parar» waits for the user to play the
 * series; «Simular» has the core play it with the coaches and goes on.
 */
export const mySeries = storedSetting(
	MY_SERIES_STORAGE_KEY,
	parse,
	defaultMySeries,
);
