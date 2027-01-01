import type { HonourCompetition } from "@rift-legends/contracts";

/** Leagues that go on today under another name. */
const RENAMED: Readonly<Record<string, string>> = {
	Champions: "LCK",
	"EU LCS": "LEC",
	"NA LCS": "LCS",
	"LTA North": "LCS",
	"LTA South": "CBLOL",
};
/** «LCK», of «LCK 2015 Spring» or of the «Champions 2014 Winter» it was. */
export function tournamentOf({
	event,
	name,
}: Pick<HonourCompetition, "event" | "name">): string {
	if (event === "firstStand") return "first-stand";
	if (event !== "league") return event;
	const league = name.replace(/ \d{4}\b.*$/, "");
	return RENAMED[league] ?? league;
}
