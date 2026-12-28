import type { Format } from "../draft-rules/availability";
import type { Emitted, Outcome } from "../server/dispatcher";
import type { SeriesConfig, SeriesState } from "./series";

export const WINS_NEEDED: Record<Format, number> = { bo1: 1, bo3: 2, bo5: 3 };

export { reject as fail } from "../server/reject";

export const done = (
	state: SeriesState,
	...facts: Emitted[]
): Outcome<SeriesState> => ({ ok: true, state, facts });

export const other = (config: SeriesConfig, team: string) =>
	config.teams[0] === team ? config.teams[1] : config.teams[0];

/** The plan has a target only in a human-vs-AI series. An omitted AI pair means two humans. */
export const humanTeam = (config: SeriesConfig): string | null => {
	const [first, second] = config.ai ?? [null, null];
	if ((first === null) === (second === null)) return null;
	return config.teams[first === null ? 0 : 1];
};
