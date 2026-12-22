import type { Emitted as Fact } from "../server/dispatcher";
import {
	includingSeason,
	type Reputation,
	reputationOf,
	type SeasonInput,
	type SeasonRecord,
	type StageFinished,
} from "./reputation";

// The reputation a career's facts give (R3), which the one read from its state
// must equal at any point.

interface Folded {
	readonly seasons: SeasonRecord[];
	readonly current: SeasonInput | null;
	readonly team: string | undefined;
}

type SeasonCreated = Omit<SeasonInput, "finished"> & { humanTeam?: string };

/**
 * The seasons of the facts. The user's club is the career's, then the one of
 * each offer taken (#1101): a season is the club's the user ends it with. A
 * sacking closes it for the user, who adds nothing until they take a club.
 */
function fold(facts: readonly Fact[]): Folded {
	let seasons: SeasonRecord[] = [];
	let sacked = false;
	let team: string | undefined;
	let current: (SeasonInput & { finished: StageFinished[] }) | null = null;
	const close = () => {
		if (current && team && !sacked)
			seasons = includingSeason(seasons, current, team);
	};
	for (const fact of facts) {
		if (fact.type === "career.created")
			team = (fact as unknown as { team: string }).team;
		else if (fact.type === "career.offerAccepted") {
			team = (fact as unknown as { to: string }).to;
			sacked = false;
		} else if (fact.type === "career.sacked") {
			close();
			sacked = true;
		} else if (fact.type === "season.created") {
			close();
			const created = fact as unknown as SeasonCreated;
			team ??= created.humanTeam;
			current = { ...created, finished: [] };
		} else if (fact.type === "competition.stageFinished")
			current?.finished.push(fact as unknown as StageFinished);
	}
	if (current && sacked) current = { ...current, finished: [] };
	return { seasons, current, team };
}

/** The finished seasons of the user's team that the facts tell of. */
export function seasonRecords(facts: readonly Fact[]) {
	const { seasons, current, team } = fold(facts);
	return current && team ? includingSeason(seasons, current, team) : seasons;
}

/** The reputation the facts give; zero before any season is created (R3). */
export function reputationOfFacts(facts: readonly Fact[]): Reputation {
	const { seasons, current, team } = fold(facts);
	return reputationOf(seasons, current, team ?? "");
}
