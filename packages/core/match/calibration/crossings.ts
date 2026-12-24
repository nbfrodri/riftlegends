import type { Side } from "@rift-legends/contracts";
import { CROSSING_ROWS, type CrossingRow } from "../composition/crossings";
import { compositionTable } from "../composition/table";
import {
	type IdentityTemplate,
	TEMPLATES,
	withIdentities,
} from "../fixtures/identities";
import { MATCH_CONTESTS, playMinute } from "../loop";
import { createMatch, type MatchSetup, type MatchState } from "../state";
import { proLines } from "./pro-crossings";
import { scenario, setup } from "./scenarios";

/** Each row of the crossing table with a favoured and a rival team that meet it, and its K9 band. */
export const K9_ROWS: readonly {
	readonly name: string;
	readonly row: CrossingRow;
	readonly favoured: IdentityTemplate;
	readonly rival: IdentityTemplate;
	/**
	 * Gain of the favoured team in pp (plan 41, §4.3): a design floor and the
	 * pro ceiling where the pro gives one; `null` keeps the row out of K9.
	 */
	readonly band: { readonly min: number; readonly max: number } | null;
}[] = [
	{
		name: "engage over poke",
		band: { min: 0.5, max: 10 },
		row: "collapseVsSiege",
		favoured: TEMPLATES.collapse,
		rival: TEMPLATES.siege,
	},
	{
		name: "poke over front-to-back",
		band: { min: 0.5, max: 10 },
		row: "siegeVsBackline",
		favoured: TEMPLATES.siege,
		rival: TEMPLATES.backline,
	},
	{
		name: "front-to-back over engage",
		band: { min: 0, max: 1.7 },
		row: "backlineVsCollapse",
		favoured: TEMPLATES.backline,
		rival: TEMPLATES.collapse,
	},
	{
		name: "front-to-back over dive, one protector",
		band: { min: 0, max: 10 },
		row: "backlineVsDive",
		favoured: TEMPLATES.backline,
		rival: TEMPLATES.dive,
	},
	{
		name: "front-to-back over dive, two protectors",
		band: { min: 0.5, max: 6.4 },
		row: "backlineVsDive",
		favoured: TEMPLATES.backlineGuarded,
		rival: TEMPLATES.dive,
	},
	{
		name: "dive over poke",
		band: { min: 0.5, max: 10 },
		row: "diveVsSiege",
		favoured: TEMPLATES.dive,
		rival: TEMPLATES.siege,
	},
	{
		name: "split over engage",
		band: { min: 0.5, max: 10 },
		row: "sidelanesVsGroup",
		favoured: TEMPLATES.sidelanes,
		rival: TEMPLATES.collapse,
	},
	{
		name: "pick over split",
		band: { min: 0.5, max: 10 },
		row: "ambushVsSidelanes",
		favoured: TEMPLATES.ambush,
		rival: TEMPLATES.sidelanes,
	},
	{
		name: "pick over a blind team",
		band: null,
		row: "ambushVsBlind",
		favoured: TEMPLATES.ambush,
		rival: TEMPLATES.none,
	},
	{
		name: "tempo over scaling, early game",
		band: null,
		row: "tempoVsScaling",
		favoured: TEMPLATES.earlyTempo,
		rival: TEMPLATES.lateScaling,
	},
	{
		name: "scaling over tempo, late game",
		band: { min: 0, max: 10 },
		row: "scalingVsTempo",
		favoured: TEMPLATES.lateScaling,
		rival: TEMPLATES.earlyTempo,
	},
];

const RUNAWAY = 120;

function winnerOf(start: MatchState): Side {
	// Folds the minutes itself: a kill after the nexus stays, the winner is the same (#1991).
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
export function crossingGain(
	entry: (typeof K9_ROWS)[number],
	pairs: number,
	from = 0,
) {
	let gain = 0;
	for (const favoured of ["blue", "red"] as const) {
		for (let seed = from; seed < from + pairs; seed++) {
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
					composition: compositionTable(setup, entry.row),
				},
			};
			gain +=
				(winnerOf(active) === favoured ? 1 : 0) -
				(winnerOf(zeroed) === favoured ? 1 : 0);
		}
	}
	return (gain * 100) / (2 * pairs);
}

/**
 * The real-champions pool with equal players and the given lineups (K59, plan
 * 41): a pro draft played without the pros.
 */
function draftScenario(
	seed: number,
	blue: MatchSetup["blue"]["roles"],
	red: MatchSetup["red"]["roles"],
): MatchSetup {
	const base = scenario(0, seed, "real-champions");
	return setup(
		seed,
		base.draft,
		base.match,
		{ ...base.blue, roles: blue },
		{ ...base.red, roles: red },
	);
}

/**
 * K59 (plan 41): the 2026 pro drafts the crossing table favours, with the real
 * champions and equal players, `seeds` seeds each, played with the crossings
 * and with every row at zero. Returns how much more often, in percentage
 * points, the favoured side wins with them, and how many pairs were played.
 */
export function proDraftGain(seeds: number) {
	let gain = 0;
	let games = 0;
	proLines()
		.lines.filter((line) => line.favoured !== null)
		.forEach((line, index) => {
			for (let s = 0; s < seeds; s++) {
				const setup = draftScenario(
					index * seeds + s,
					line.roles.blue,
					line.roles.red,
				);
				const active = createMatch(setup);
				const zeroed: MatchState = {
					...active,
					context: {
						...active.context,
						composition: compositionTable(setup, CROSSING_ROWS),
					},
				};
				gain +=
					(winnerOf(active) === line.favoured ? 1 : 0) -
					(winnerOf(zeroed) === line.favoured ? 1 : 0);
				games++;
			}
		});
	return { gain: (gain * 100) / games, games };
}
