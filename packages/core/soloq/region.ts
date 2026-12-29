import type { SoloqParams } from "@rift-legends/contracts";
import { domesticLeagues } from "../content/league-rules";
import { leagueOfCountry } from "../content/region-countries";

const regions: Readonly<Record<string, SoloqParams["region"]>> = {
	LCK: "KR",
	LPL: "CN",
	LEC: "EUW",
	LCS: "NA",
	CBLOL: "BR",
	LCP: "LCP",
};

/** The solo queue of a league, or of the country of whoever has none. */
export function soloqRegion(league: string | undefined, nationality?: string) {
	const home = league ?? (nationality && leagueOfCountry(nationality));
	const top = home && domesticLeagues.get(home);
	return top ? regions[top] : undefined;
}
