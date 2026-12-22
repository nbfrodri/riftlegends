import type { StaffMember } from "@rift-legends/contracts";
import { realContractEnds } from "@rift-legends/contracts/real-contract-ends";
import contractEnds from "../content/real/contract-ends.json";
import players from "../content/real/players.json";
import secondPlayers from "../content/real/second-division-players.json";
import secondStaff from "../content/real/second-division-staff.json";
import secondTeams from "../content/real/second-division-teams.json";
import staff from "../content/real/staff.json";
import teams from "../content/real/teams.json";
import type { OpeningContent } from "./opening-contracts";

/** The packaged real world on the first day of a career, both divisions. */
export const realOpening = (): OpeningContent => ({
	season: 2026,
	players: [...players, ...secondPlayers] as OpeningContent["players"],
	staff: [...staff, ...secondStaff] as StaffMember[],
	teams: [...teams, ...secondTeams],
	ends: realContractEnds.parse(contractEnds),
});
