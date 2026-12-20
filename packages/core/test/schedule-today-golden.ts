import { writeFileSync } from "node:fs";
import { matchSetup } from "../match/fixtures/setup";
import { matchContests, playMatch } from "../match/loop";
import { TODAY } from "../match/schedule";

/** The golden of V3 (plan 45, #1395): the game of seed 42 with today's calendar. */
export const SCHEDULE_TODAY_GOLDEN = new URL(
	"./fixtures/schedule-today.golden",
	import.meta.url,
);

const HEADER = "# The game of seed 42 with today's calendar (#1395, #1396)\n";

/** The golden's text: its header, then the game's events as JSON. */
export function scheduleTodayText(): string {
	const { events } = playMatch(matchSetup({ seed: 42 }), matchContests(TODAY));
	return `${HEADER}${JSON.stringify(events)}\n`;
}

/** Rewrites the golden; only `pnpm goldens:update` calls it. */
export function writeScheduleToday() {
	writeFileSync(SCHEDULE_TODAY_GOLDEN, scheduleTodayText());
}
