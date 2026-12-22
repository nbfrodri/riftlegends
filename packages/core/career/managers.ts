import { type AiManager, MANAGER_PROFILES } from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import type { LoadedContent } from "../draft/series";
import { drawNick, nickKey } from "../identity/nick";
import { max } from "../math/int";
import { pick } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng, type Rng } from "../rng/streams";
import { seasonInput, withSeasonOf } from "./offer-flow";
import {
	type Reputation,
	reputation,
	type SeasonInput,
	startClub,
} from "./reputation";

// The managers of the AI clubs (plan 52, §4.2; #1758): generated from the
// season's seed with the `managers` stream, never real people. The profile
// is drawn without regard to the club and never changes. The reputation is
// the user's function over the manager's own seasons.

type Teams = SeasonInput["teams"];

/** What a manager is drawn from: a club of a season, and the nicks taken. */
interface ManagerDraw {
	readonly seed: number;
	readonly year: number;
	readonly team: string;
	/** Its place in the career's catalog, from 1: its id. */
	readonly index: number;
	readonly teams: Teams;
	readonly content: LoadedContent;
	/** `nickKey` of every nick it cannot have, real ones included. */
	readonly taken: ReadonlySet<string>;
}

/** The keys of the real nicks of the content: players, staff and coaches (N2). */
export function realNickKeys({ content, match }: LoadedContent): Set<string> {
	return new Set(
		[
			...content.players.map(({ handle }) => handle),
			...(match.staff ?? []).map(({ name }) => name),
			...match.teams.map(({ coach }) => coach.name),
		].map(nickKey),
	);
}

/** A nationality of the players of `team`'s league, the commoner the likelier. */
function nationalityOf(
	rng: Rng,
	{ team, teams, content }: ManagerDraw,
): string | undefined {
	const league = teams.find(({ id }) => id === team)?.competition;
	const rivals = new Set(
		teams.filter((row) => row.competition === league).map(({ id }) => id),
	);
	const local = content.content.players.flatMap(
		({ team: club, nationality }) =>
			nationality && rivals.has(club) ? [nationality] : [],
	);
	return local.length ? pick(rng, local) : undefined;
}

/**
 * A new manager for `team` (G2): the profile, the nationality and then the
 * nick, from the stream of the season, the index and the club. The club as
 * the season seeds it is its reputation until it closes a season (R2).
 */
export function generateManager(draw: ManagerDraw): AiManager {
	const { seed, year, team, index, teams, taken } = draw;
	const start = startClub(teams, team);
	if (!start) throw new RangeError(`${team} is not a team of the season`);
	const rng = createRng(
		deriveSeed(seed, SCOPES.managers, year, index, ...idWords(team)),
	);
	const profile = pick(rng, MANAGER_PROFILES);
	const nationality = nationalityOf(rng, draw);
	return {
		id: `manager-${index}`,
		nick: drawNick(rng, taken),
		...(nationality ? { nationality } : {}),
		profile,
		team,
		since: year,
		start,
		records: [],
	};
}

/**
 * A manager for every club of `season` but the user's (G1), in the order of
 * their ids, each with a nick none of the others nor any real one has.
 */
export function initialManagers(
	season: Pick<RunningSeason, "seed" | "year" | "graph">,
	content: LoadedContent,
	humanTeam: string,
): AiManager[] {
	const teams = [...season.graph.teams.values()];
	const taken = realNickKeys(content);
	const clubs = teams
		.map(({ id }) => id)
		.filter((id) => id !== humanTeam)
		.sort();
	return clubs.map((team, n) => {
		const manager = generateManager({
			seed: season.seed,
			year: season.year,
			team,
			index: n + 1,
			teams,
			content,
			taken,
		});
		taken.add(nickKey(manager.nick));
		return manager;
	});
}

/** The place of a manager in the order the career generated them. */
export const managerIndex = ({ id }: AiManager): number =>
	Number(id.slice("manager-".length));

/**
 * The index of the next manager of the catalog, in the season of `year`: one
 * past the highest, from `<year>01` on. The ones that retire left their club
 * years before, so an id is never handed to another manager.
 */
export const nextManagerIndex = (
	managers: readonly AiManager[],
	year: number,
): number => managers.map(managerIndex).reduce(max, year * 100) + 1;

/** The reputation of a manager: of its seasons, or of its club if none (G4). */
export const managerReputation = ({ records, start }: AiManager): Reputation =>
	reputation({ seasons: records, start });

/** The managers once `closed` ends: each club's season, for its manager. */
export function closeManagerSeasons(
	managers: readonly AiManager[],
	closed: RunningSeason,
): AiManager[] {
	const input = seasonInput(closed);
	return managers.map((manager) =>
		manager.team === null
			? manager
			: {
					...manager,
					records: withSeasonOf(manager.records, input, manager.team),
				},
	);
}
