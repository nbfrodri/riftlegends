import { storedSetting } from "./stored-setting";

/** The turn lengths on offer (plan 32, decision 3). */
export const TURN_SECONDS = [20, 30, 45, 60] as const;
type TurnSeconds = (typeof TURN_SECONDS)[number];

/**
 * Settings > Match (plan 32, E2): whether a new series starts with the turn
 * timer, and how long each of the user's turns lasts. Each series can still
 * turn its own timer on or off.
 */
export interface DraftTimerSetting {
	enabled: boolean;
	seconds: TurnSeconds;
}

export const DRAFT_TIMER_STORAGE_KEY = "riftlegends.draftTimer";

export const defaultDraftTimer: DraftTimerSetting = Object.freeze({
	enabled: false,
	seconds: 30,
});

const isSeconds = (value: unknown): value is TurnSeconds =>
	TURN_SECONDS.some((seconds) => seconds === value);

function parse(value: unknown): DraftTimerSetting | null {
	if (typeof value !== "object" || value === null) return null;
	const { enabled, seconds } = value as Record<string, unknown>;
	return typeof enabled === "boolean" && isSeconds(seconds)
		? { enabled, seconds }
		: null;
}

export const draftTimer = storedSetting(
	DRAFT_TIMER_STORAGE_KEY,
	parse,
	defaultDraftTimer,
);
