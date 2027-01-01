import type { CheckedCareer } from "@rift-legends/contracts";
import { patchZero } from "../meta/power";
import type { Emitted } from "../server/dispatcher";
import {
	type Career,
	type CareerSetup,
	type CareerState,
	seasonOf,
} from "./career";
import { objectiveChangesOf } from "./club-objectives";
import { signContracts } from "./contracts";
import { NO_DILEMMAS } from "./dilemmas/state";
import { restoreFinances } from "./finances";
import type { Move } from "./history";
import { initialManagers } from "./managers";
import { readMarket } from "./market-deals";
import { readYears, savedYears, withYears } from "./player-years";
import { closedSeason, restoreAiBoards } from "./restored-boards";
import { withRosterMoves } from "./rosters";
import { gradedHistory } from "./sacking-state";
import {
	readKeptSeason,
	readRecords,
	type SavedSeason,
	type SeriesRow,
	saveSeason,
	unchanged,
} from "./saved-season";
import { withSeriesStaff } from "./staff";
import { type StaffFact, tenuresOf } from "./staff-tenure";
import { withStaffYears } from "./staff-years";
import {
	aligned,
	readState,
	StateJson,
	writeFields,
	writeState,
} from "./state-json";
import { restoreWait, withoutUser } from "./waiting";

// How a career is saved and read back (plan 13, #729): one JSON state with its
// season, one row per series record (#727) and its content copy, written once
// when the career is created. Only the host's setup is not saved: the career
// read back takes the setup of the core that reads it.

/** What a career's file gives back to read the career. */
export interface SavedCareer {
	/** The content copy, as `careerContent` wrote it. */
	readonly content: string;
	readonly state: string;
	readonly series: Iterable<SeriesRow>;
	/** The year of the first season its facts tell, when its file is read. */
	readonly firstSeason?: number | undefined;
	/** The closed seasons checked before, whose rows `series` leaves out. */
	readonly checkedSeasons?: ReadonlySet<number> | undefined;
}

const careerOf = ({ career }: CareerState): Career => {
	if (!career) throw new Error("There is no career to save");
	return career;
};

/**
 * The career's content copy in the state's JSON, which keeps the order of
 * keys: the core walks some content objects in that order.
 */
export const careerContent = (state: CareerState): string =>
	writeState(careerOf(state).content);

/** Saves the career; with the state of the last save, only its new series rows. */
export function saveCareer(
	state: CareerState,
	previous?: CareerState,
): SavedSeason {
	const {
		id,
		team,
		versions,
		set,
		seed,
		development,
		staffDevelopment,
		sacking,
		sackingChosen,
		objectives,
		askedByPlaceSince,
		verdicts,
		history,
		sacked,
		offers,
		records,
		staffPositions,
		managers,
		contracts,
		market,
		searches,
		directorLimits,
		dilemmas,
		season,
	} = careerOf(state);
	const { state: kept, ...rows } = saveSeason(season, previous?.career?.season);
	return {
		state: writeFields({
			// What the years made of the players changes once a season.
			development: unchanged(
				development,
				(years) => new StateJson(writeState(savedYears(years))),
			),
			...(staffDevelopment?.length && {
				staffDevelopment: unchanged(staffDevelopment),
			}),
			// A save writes only the pages that differ (#2050): the contracts, which
			// few commands change, keep their place, and the season follows them.
			contracts: aligned(writeState(contracts)),
			season: new StateJson(kept),
			id,
			team,
			versions,
			set,
			seed,
			sacking,
			sackingChosen,
			objectives,
			...(askedByPlaceSince !== undefined && { askedByPlaceSince }),
			verdicts,
			history,
			sacked,
			offers,
			records,
			staffPositions,
			managers,
			...(dilemmas !== NO_DILEMMAS && { dilemmas }),
			market,
			...(searches && { searches }),
			...(directorLimits && { directorLimits }),
		}),
		...rows,
	};
}

/** What a saved career's JSON gives back, before the host checks it (#966). */
export const parseCareer = ({
	content,
	state,
	series,
	firstSeason,
	checkedSeasons,
}: SavedCareer) => ({
	content: readState(content),
	state: readState(state),
	records: readRecords(series),
	firstSeason,
	checkedSeasons,
});

/**
 * A career saved before the takeovers (#1761) kept the manager of the club the
 * user took: it goes to the pool. In the club of a sacked user, only one hired
 * since the sacking holds the bench.
 */
const withoutReplaced = (
	managers: Career["managers"],
	{ team, sacked }: Pick<Career, "team" | "sacked">,
) =>
	managers.map((manager) =>
		manager.team === team && (!sacked || manager.since < sacked.season)
			? { ...manager, team: null }
			: manager,
	);

/**
 * Reads a saved career with its own content, on the setup of this core. Its
 * state and records are the ones `checkSavedCareer` accepted (#966). The save
 * does not keep what its facts tell: the last two seasons' for the boards,
 * their objectives and the wait (`boardFacts`), this season's for the money (`financeFacts`)
 * and every one of the staff (`staffFacts`). `moves` are the whole career's:
 * they also tell the seasons of each player in a region (#2046).
 */
export function readCareer(
	setup: CareerSetup,
	saved: CheckedCareer,
	boardFacts: readonly Emitted[] = [],
	moves: readonly Move[] = [],
	financeFacts: readonly Emitted[] = [],
	staffFacts: readonly StaffFact[] = [],
): CareerState {
	const { content } = saved;
	const {
		season: kept,
		managers: savedManagers,
		contracts,
		market,
		development: savedDevelopment,
		dilemmas = NO_DILEMMAS,
		...career
	} = saved.state;
	const development = readYears(savedDevelopment);
	const aged = withStaffYears(
		withYears(content, content, development),
		career.staffDevelopment,
	);
	const season = {
		...seasonOf(career.set, aged),
		...readKeptSeason(kept, saved.records, aged),
	};
	// Saved before the AI managers: the ones of its season's seed (#1758).
	const managers =
		savedManagers ??
		(season.season ? initialManagers(season.season, content, career.team) : []);
	const finances = restoreFinances(
		season.season,
		content.previousSeason,
		financeFacts,
		boardFacts,
		career.askedByPlaceSince,
	);
	const objectiveChanges = objectiveChangesOf(boardFacts);
	const history = gradedHistory(
		{ ...career, finances, objectiveChanges },
		season.season ? closedSeason(season.season, boardFacts) : null,
	);
	const restored = restoreAiBoards(
		season.season,
		{
			...career,
			finances,
			objectiveChanges,
			managers: withoutReplaced(managers, career),
		},
		boardFacts,
	);
	const read = withRosterMoves(
		{
			...career,
			content,
			development,
			objectiveChanges,
			history,
			// One sacked before the wait existed still had its user's series.
			season: career.sacked ? withoutUser(season) : season,
			contracts: contracts ?? [],
			tenures: tenuresOf(staffFacts),
			clubMoves: new Map(),
			market: readMarket(market),
			dilemmas,
			meta: patchZero(content.content.champions),
			...restored,
			...restoreWait(career.sacked, boardFacts),
			finances,
			recordRows: setup.recordRows,
		},
		moves,
	);
	const running = read.season.season;
	// Saved before the contracts: everyone signs in the club they are in now.
	const unsigned = contracts === undefined && running;
	return {
		setup,
		career: {
			...read,
			season: withSeriesStaff(read, read.season),
			...(unsigned && { contracts: signContracts(running, career.set) }),
		},
	};
}
