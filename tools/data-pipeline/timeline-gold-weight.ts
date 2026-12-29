import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { TimelineGame } from "./timelines.ts";

const none = { takes: 0, slope: 0 };
const spans = { until15: none, until20: none, from15: none };
export const goldWeights = (
	_games: readonly TimelineGame[],
	_snapshots: readonly RealSnapshot[],
) => ({ matched: 0, fight: spans, siege: spans, objective: spans });
