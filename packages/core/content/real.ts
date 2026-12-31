import {
	type AiContent,
	aiContent,
	type CareerPeople,
	careerPeople,
	type MatchContent,
	matchContent,
	type PreviousSeason,
	previousSeason as previousSeasonSchema,
	type RealHonours,
	realHonours,
} from "@rift-legends/contracts";
import { withBirthYear } from "../staff/aging";
import { contentVersionOf, playerContentVersionOf } from "../version";
import { identities, rules, spellCooldowns } from "./data";
import { withoutPersonality } from "./personalities";
import academies from "./real/academies.json";
import champions from "./real/champions/champions.json";
import counters from "./real/champions/counters.json";
import matchups from "./real/champions/matchups.json";
import provenance from "./real/champions/provenance.json";
import synergies from "./real/champions/synergies.json";
import { players as freeAgents } from "./real/free-agents.json";
import { players as legends } from "./real/legends.json";
import {
	competitions as honourCompetitions,
	players as honourPlayers,
} from "./real/player-honours.json";
import playerStats from "./real/player-stats.json";
import players from "./real/players.json";
import secondPlayers from "./real/second-division-players.json";
import secondStaff from "./real/second-division-staff.json";
import secondTeams from "./real/second-division-teams.json";
import staff from "./real/staff.json";
import { staff as staffSources } from "./real/staff-roles.json";
import summoners from "./real/summoners.json";
import teamStats from "./real/team-stats.json";
import teams from "./real/teams.json";
import { championSpells } from "./summoners";

export interface PackagedContent {
	readonly season: number;
	readonly previousSeason: PreviousSeason;
	readonly honours: RealHonours;
	readonly draft: AiContent;
	readonly match: MatchContent;
	/** Content version of this set, as `CONTENT_VERSION` is of the fictional one. */
	readonly version: number;
}

const source = {
	champions,
	matchups,
	counters,
	synergies,
	players,
	teams,
	summoners,
};

/**
 * The real LoL content of plan 11: the Leaguepedia snapshot of the six top
 * leagues with the champions derived from it. Team plans and game rules are
 * shared with the fictional set. Champion names repeat their ids: the UI takes
 * the real names from the asset cache (R4).
 */
function load(): PackagedContent {
	if (playerStats.provenance.season !== teamStats.provenance.season)
		throw new Error("Player and team stats must cover the same season");
	const previousSeason = previousSeasonSchema.parse({
		year: playerStats.provenance.season,
		players: playerStats.players,
		teams: teamStats.teams,
	});
	const honours = realHonours.parse({
		competitions: honourCompetitions,
		players: honourPlayers,
	});
	const spells = championSpells();
	const draft = aiContent.parse({
		champions: champions.map(
			({
				cc: _cc,
				mobility: _mobility,
				frontline: _frontline,
				melee: _melee,
				...rest
			}) => rest,
		),
		matchups,
		counters,
		synergies,
		identities,
		players: players.map(
			({
				attributes: _attributes,
				leader: _leader,
				mastery: _mastery,
				...rest
			}) => rest,
		),
	});
	const match = matchContent.parse({
		players: players.map(({ id, attributes, leader, mastery }) => ({
			id,
			attributes,
			leader,
			mastery,
		})),
		teams,
		staff,
		champions: champions.map(({ id, cc, mobility, frontline, melee }) => {
			const pairs = spells.get(id);
			return {
				id,
				cc,
				mobility,
				frontline,
				melee,
				...(pairs ? { spells: pairs } : {}),
			};
		}),
		spellCooldowns,
		rules,
	});
	return {
		draft,
		match,
		// Staff (#1442) and player personality effects stay out of exhibition
		// facts until the simulation reads them.
		version: playerContentVersionOf({
			...source,
			staff,
			previousSeason,
			honours,
		}),
		previousSeason,
		honours,
		season: provenance.tierSeasons.current,
	};
}

let loaded: PackagedContent | undefined;

/** Parsed on first use, so sessions that only play fictional content never pay for it. */
export const loadRealContent = (): PackagedContent => {
	loaded ??= load();
	return loaded;
};

let careerOnly: { people: CareerPeople; version: number } | undefined;

/** What only a career copies (plan 53): quick draft and Torneo never load it. */
function loadPeople(version: number) {
	const people = careerPeople.parse({
		secondDivisions: {
			teams: secondTeams,
			players: secondPlayers,
			staff: secondStaff,
			academies,
		},
		legends: legends.map(
			({ points: _points, status: _status, ...rest }) => rest,
		),
		freeAgents: freeAgents.map(({ levelToday: _level, ...rest }) => rest),
	});
	return { people, version: contentVersionOf({ version, people }) };
}

export function loadRealCareerContent() {
	const { draft, match, version, previousSeason, honours, season } =
		loadRealContent();
	careerOnly ??= loadPeople(version);
	// Only the new career consults Leaguepedia. Its copy keeps the estimate.
	const since = new Map(staffSources.map((row) => [row.id, row.since]));
	const members = match.staff?.map((member) =>
		withBirthYear(member, since.get(member.id)),
	);
	return {
		content: draft,
		match: members ? { ...match, staff: members } : match,
		previousSeason,
		honours,
		season,
		...careerOnly,
	};
}

let exhibitionVersion: number | undefined;

/** Exhibition seasons only load the draft and match data. */
export function loadRealExhibitionContent() {
	const { draft: content, match } = loadRealContent();
	// Starting ratings only affect career rankings, secondary positions career
	// lineups (plan 50) and personalities career offers (plan 17), not
	// exhibition games.
	exhibitionVersion ??= contentVersionOf({
		...source,
		players: players.map(({ roles: _roles, ...player }) =>
			withoutPersonality(player),
		),
		teams: teams.map(({ rating: _rating, ...team }) => team),
	});
	return { content, match, version: exhibitionVersion };
}
