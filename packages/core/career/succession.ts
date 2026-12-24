import type { AiManager } from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import { nickKey } from "../identity/nick";
import { max } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { startBoard } from "./ai-boards";
import type { Career } from "./career";
import {
	generateManager,
	managerIndex,
	managerReputation,
	nextManagerIndex,
	realNickKeys,
} from "./managers";
import { type OfferClub, offerClubs } from "./offers";
import { prestigeTeams } from "./prestige";
import { maxOfferLevel } from "./reputation";

// Who takes over a club without a manager (plan 52, §4.5; #1761). The pool is
// the managers of the catalog without a club. Which clubs are vacant follows
// from the state alone, so a career hires the same whether it closed or not.

/** The preseasons in a row without a club after which a manager retires (H4). */
const IDLE_PRESEASONS = 3;

interface Succession {
	readonly career: Career;
	readonly facts: readonly Emitted[];
}

/** The clubs that can hire now, the strongest first: it chooses before. */
function hiringClubs(career: Career, season: RunningSeason): OfferClub[] {
	const teams = prestigeTeams(season, career.finances);
	const held = new Set(career.managers.map(({ team }) => team));
	if (!career.sacked) held.add(career.team);
	// A club that waits for the user's answer hires after it (H1).
	for (const { team } of career.offers) held.add(team);
	const vacant = teams.filter(({ id }) => !held.has(id));
	// Most commands leave every club held: they stop here.
	if (!vacant.length) return [];
	const hiring = new Set(vacant.map(({ id }) => id));
	return offerClubs(teams)
		.filter(({ id }) => hiring.has(id))
		.sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1));
}

/** The best of the pool that reaches the club, as offers reach the user. */
function fromPool(
	managers: readonly AiManager[],
	{ level }: OfferClub,
	dismissed: string | undefined,
): AiManager | undefined {
	const [best] = managers
		.filter(({ id, team }) => team === null && id !== dismissed)
		.map((manager) => ({ manager, value: managerReputation(manager).value }))
		.filter(({ value }) => level <= maxOfferLevel(value))
		.sort(
			(a, b) =>
				b.value - a.value || managerIndex(a.manager) - managerIndex(b.manager),
		);
	return best?.manager;
}

/** A new manager for the club, of the reputation of its level. */
function newcomer(career: Career, season: RunningSeason, team: string) {
	const { managers, content } = career;
	return generateManager({
		seed: season.seed,
		year: season.year,
		team,
		index: nextManagerIndex(managers, season.year),
		teams: prestigeTeams(season, career.finances),
		content,
		taken: new Set([
			...realNickKeys(content),
			...managers.map(({ nick }) => nickKey(nick)),
		]),
	});
}

/** `career` with the best manager `club` can get. */
function hire(career: Career, season: RunningSeason, club: OfferClub) {
	const { managers } = career;
	const { dismissed } = career.aiBoards.get(club.id) ?? {};
	const known = fromPool(managers, club, dismissed);
	const manager = known
		? { ...known, team: club.id, since: season.year }
		: newcomer(career, season, club.id);
	return {
		manager,
		career: {
			...career,
			managers: known
				? managers.map((other) => (other === known ? manager : other))
				: [...managers, manager],
		},
	};
}

/**
 * Leaves every club with who should hold it: the AI manager of the user's
 * club goes to the pool (H2), and each vacant club without an open offer to
 * the user hires (H1). Its board starts with full trust; nothing else of the
 * club changes (H3). With nothing to do, it returns the same career.
 */
export function handOver(career: Career): Succession {
	const { season } = career.season;
	if (!season) return { career, facts: [] };
	const facts: Emitted[] = [];
	const managers = career.managers.map((manager) => {
		if (career.sacked || manager.team !== career.team) return manager;
		facts.push({
			type: "career.managerLeft",
			team: career.team,
			manager: manager.id,
			reason: "replaced",
		});
		return { ...manager, team: null };
	});
	let next: Career = { ...career, managers };
	const aiBoards = new Map(career.aiBoards);
	for (const club of hiringClubs(next, season)) {
		const hired = hire(next, season, club);
		next = hired.career;
		aiBoards.set(club.id, startBoard(season, club.id, career.finances));
		facts.push({
			type: "career.managerHired",
			team: club.id,
			manager: hired.manager.id,
		});
	}
	if (!facts.length) return { career, facts };
	return { career: { ...next, aiBoards }, facts };
}

/**
 * The season a manager without a club lost it in: the one after the last it
 * closed with one, or the one it took its last club in.
 */
const leftIn = ({ since, records }: AiManager) =>
	max(since, (records.at(-1)?.season ?? 0) + 1);

/**
 * At a preseason, once the vacant clubs have hired: the managers that spend
 * their third in a row without a club retire and leave the catalog (H4).
 */
export function retireIdle(career: Career): Succession {
	const year = career.season.season?.year;
	if (year === undefined) return { career, facts: [] };
	const retired = career.managers.filter(
		(manager) =>
			manager.team === null && year - leftIn(manager) >= IDLE_PRESEASONS,
	);
	if (!retired.length) return { career, facts: [] };
	return {
		career: {
			...career,
			managers: career.managers.filter((manager) => !retired.includes(manager)),
		},
		facts: retired.map(({ id }) => ({
			type: "career.managerLeft",
			manager: id,
			reason: "retired",
		})),
	};
}
