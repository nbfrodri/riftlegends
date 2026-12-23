import type { StaffMember } from "@rift-legends/contracts";
import { contractEndsOf } from "../content/contract-ends";
import players from "../content/real/players.json";
import secondPlayers from "../content/real/second-division-players.json";
import secondStaff from "../content/real/second-division-staff.json";
import secondTeams from "../content/real/second-division-teams.json";
import staff from "../content/real/staff.json";
import teams from "../content/real/teams.json";
import type { OpeningContent } from "./opening-contracts";

type SeededTeam = OpeningContent["teams"][number] & { readonly seed: number };

/** The packaged real world on the first day of a career, both divisions. */
export const realOpening = (): Omit<OpeningContent, "teams"> & {
	readonly teams: readonly SeededTeam[];
} => ({
	season: 2026,
	players: [...players, ...secondPlayers] as OpeningContent["players"],
	staff: [...staff, ...secondStaff] as StaffMember[],
	teams: [...teams, ...secondTeams],
	ends: contractEndsOf("real"),
});
