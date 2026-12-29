import type { CareerSoloq, SoloqParams } from "@rift-legends/contracts";
import { domesticLeagues } from "../content/league-rules";
import { leagueOfCountry } from "../content/region-countries";
import { ladder, type SoloqPlayer } from "../soloq/ladder";
import type { CareerState } from "./career";
import { everyone } from "./market-people";

const regions: Readonly<Record<string, SoloqParams["region"]>> = {
	LCK: "KR",
	LPL: "CN",
	LEC: "EUW",
	LCS: "NA",
	CBLOL: "BR",
	LCP: "LCP",
};

export function soloqRegion(league: string | undefined, nationality?: string) {
	const home = league ?? (nationality && leagueOfCountry(nationality));
	const top = home && domesticLeagues.get(home);
	return top ? regions[top] : undefined;
}

export function careerSoloqView(
	{ career }: CareerState,
	params: SoloqParams,
): CareerSoloq | null {
	const season = career?.season.season;
	if (!career || !season) return null;
	const clubs = new Map(
		season.content.match.teams.map(({ id, league }) => [id, league]),
	);
	// A release has no destination. Keep the last club he actually joined.
	const homes = new Map<string, string>();
	for (const { id, team } of career.content.content.players)
		homes.set(id, team);
	for (const [id, moves] of career.clubMoves) {
		for (const { to } of moves) if (to) homes.set(id, to);
	}
	const players: SoloqPlayer[] = [];
	for (const { id, handle, team, nationality, level } of everyone(season)) {
		const club = team ?? homes.get(id);
		const league = club ? clubs.get(club) : undefined;
		if (soloqRegion(league, nationality) === params.region)
			players.push({ id, handle, level, kind: "pro" });
	}
	return {
		...params,
		entries: ladder({ ...params, seed: season.seed }, players),
	};
}
