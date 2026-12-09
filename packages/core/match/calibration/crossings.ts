import type { Side } from "@rift-legends/contracts";
import type { CrossingRow } from "../composition/crossings";
import { compositionTable } from "../composition/table";
import {
	type IdentityTemplate,
	TEMPLATES,
	withIdentities,
} from "../fixtures/identities";
import { MATCH_CONTESTS, playMinute } from "../loop";
import { createMatch, type MatchState } from "../state";
import { scenario } from "./scenarios";

/** Each row of the crossing table with a favoured and a rival team that meet it. */
export const K9_ROWS: readonly {
	readonly name: string;
	readonly row: CrossingRow;
	readonly favoured: IdentityTemplate;
	readonly rival: IdentityTemplate;
}[] = [
	{
		name: "engage over poke",
		row: "collapseVsSiege",
		favoured: TEMPLATES.collapse,
		rival: TEMPLATES.siege,
	},
	{
		name: "poke over front-to-back",
		row: "siegeVsBackline",
		favoured: TEMPLATES.siege,
		rival: TEMPLATES.backline,
	},
	{
		name: "front-to-back over engage",
		row: "backlineVsCollapse",
		favoured: TEMPLATES.backline,
		rival: TEMPLATES.collapse,
	},
	{
		name: "front-to-back over dive, one protector",
		row: "backlineVsDive",
		favoured: TEMPLATES.backline,
		rival: TEMPLATES.dive,
	},
	{
		name: "front-to-back over dive, two protectors",
		row: "backlineVsDive",
		favoured: TEMPLATES.backlineGuarded,
		rival: TEMPLATES.dive,
	},
	{
		name: "dive over poke",
		row: "diveVsSiege",
		favoured: TEMPLATES.dive,
		rival: TEMPLATES.siege,
	},
	{
		name: "split over engage",
		row: "sidelanesVsGroup",
		favoured: TEMPLATES.sidelanes,
		rival: TEMPLATES.collapse,
	},
	{
		name: "pick over split",
		row: "ambushVsSidelanes",
		favoured: TEMPLATES.ambush,
		rival: TEMPLATES.sidelanes,
	},
	{
		name: "pick over a blind team",
		row: "ambushVsBlind",
		favoured: TEMPLATES.ambush,
		rival: TEMPLATES.none,
	},
	{
		name: "tempo over scaling, early game",
		row: "tempoVsScaling",
		favoured: TEMPLATES.earlyTempo,
		rival: TEMPLATES.lateScaling,
	},
	{
		name: "scaling over tempo, late game",
		row: "scalingVsTempo",
		favoured: TEMPLATES.lateScaling,
		rival: TEMPLATES.earlyTempo,
	},
];

const RUNAWAY = 120;

function winnerOf(start: MatchState): Side {
	let state = start;
	while (state.winner === null) {
		if (state.minute >= RUNAWAY)
			throw new Error(`No nexus fell in ${RUNAWAY} minutes`);
		state = playMinute(state, MATCH_CONTESTS).state;
	}
	return state.winner;
}

/**
 * K9 (plan 08, #351): `pairs` balanced games per favoured side, each played
 * with the row as it is and with only that row at zero in `edge`, same seed
 * and lineups. Returns how much more often, in percentage points, the
 * favoured team wins with the row.
 */
export function crossingGain(entry: (typeof K9_ROWS)[number], pairs: number) {
	let gain = 0;
	for (const favoured of ["blue", "red"] as const) {
		for (let seed = 0; seed < pairs; seed++) {
			const base = scenario(0, seed, "control");
			const setup =
				favoured === "blue"
					? withIdentities(base, entry.favoured, entry.rival)
					: withIdentities(base, entry.rival, entry.favoured);
			const active = createMatch(setup);
			const zeroed: MatchState = {
				...active,
				context: {
					...active.context,
					composition: compositionTable(
						setup.draft,
						setup.match,
						setup.blue,
						setup.red,
						entry.row,
					),
				},
			};
			gain +=
				(winnerOf(active) === favoured ? 1 : 0) -
				(winnerOf(zeroed) === favoured ? 1 : 0);
		}
	}
	return (gain * 100) / (2 * pairs);
}
