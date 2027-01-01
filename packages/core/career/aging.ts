import {
	AGE_ROLE_SHIFT,
	type ContentDatabase,
	developedPlayers,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts";
import { max } from "../math/int";
import { developmentAge, roleMedianAges } from "../players/age";
import { initialKnowledge, peakRange } from "../scouting/knowledge";
import type { Career, CareerState } from "./career";

// How old the players of a career are in a season: the same age for what they
// are worth (plan 30) and for what the year makes of them (plan 16).

/** The same date for staff and players, including in the preseason. */
export const ageDate = (year: number) => `${year}-01-15`;

type AgedPlayers = Parameters<typeof roleMedianAges>[0];
/** The medians of a career's players, of the last day they were asked for. */
const knownMedians = new WeakMap<
	AgedPlayers,
	{ readonly today: string; readonly ages: ReturnType<typeof roleMedianAges> }
>();

/** `roleMedianAges`, which reads every player, once per career and year. */
function mediansOf(players: AgedPlayers, today: string) {
	const known = knownMedians.get(players);
	if (known?.today === today) return known.ages;
	const ages = roleMedianAges(players, today);
	knownMedians.set(players, { today, ages });
	return ages;
}

/**
 * His age in the season `year`, and whether it is estimated: that of 15
 * January, whatever day of November its preseason opens on, so each preseason
 * adds a year to everyone.
 */
export function agingIn(
	{ content }: Pick<Career, "content">,
	year: number,
	player: AgedPlayers[number],
) {
	const today = ageDate(year);
	const medians = mediansOf(content.content.players, today);
	return developmentAge(player, today, medians);
}

/** The central peak used by scouting (S7), before role and personal shifts. */
const BASE_PEAK = 25;

type Player = Pick<
	ContentDatabase["players"][number],
	"id" | "team" | "role" | "birthDate"
>;

/** The figures a preseason changed of a player: what they were and are. */
type Changed = Pick<
	NonNullable<
		NonNullable<ContentDatabase["players"][number]["development"]>["last"]
	>,
	"before" | "changes"
>;
type Changes = ReadonlyMap<string, Changed>;
const NO_CHANGES: Changes = new Map();
/** What each preseason changed, read once: the facts are in the career's file. */
const knownChanges = new WeakMap<Career["development"], Changes>();

/** What the preseason of `year` changed, by player; nothing in the first. */
function lastChanges(state: CareerState, year: number): Changes {
	const { career } = state;
	if (!career?.development.size) return NO_CHANGES;
	const known = knownChanges.get(career.development);
	if (known) return known;
	const rows = toldIn(state, year);
	const before = figuresBefore(state, career, year, rows);
	const changes = new Map(
		rows.map(({ player, attributes }) => [
			player,
			{ before: before.get(player) ?? {}, changes: attributes },
		]),
	);
	knownChanges.set(career.development, changes);
	return changes;
}

function toldIn({ setup }: CareerState, year: number) {
	const told = setup.developed?.(year);
	return told ? developedPlayers.parse(told) : [];
}

/**
 * The figures `rows` changed as they were: each from the last preseason that
 * had changed it, or from the start of the career.
 */
function figuresBefore(
	state: CareerState,
	{ content, development }: Career,
	year: number,
	rows: ReturnType<typeof toldIn>,
) {
	const opening = new Map(
		content.match.players.map(({ id, attributes }) => [id, attributes]),
	);
	const figures = new Map(
		rows.map(({ player, attributes }) => {
			const start = opening.get(player);
			const own: Partial<Record<PlayerAttribute, number>> = {};
			for (const key of PLAYER_ATTRIBUTES)
				if (start && attributes[key]) own[key] = start[key];
			return [player, own];
		}),
	);
	let years = 0;
	for (const { levels } of development.values())
		years = max(years, levels.length);
	for (let past = year - years + 1; past < year; past++)
		for (const { player, attributes } of toldIn(state, past)) {
			const own = figures.get(player);
			for (const key of PLAYER_ATTRIBUTES) {
				const change = attributes[key];
				if (own && change && key in own) own[key] = change[0];
			}
		}
	return figures;
}

/** The players with their age, their peak as the user knows it and their last year. */
export function withDevelopment<P extends Player>(
	state: CareerState,
	players: readonly P[],
) {
	const { career } = state;
	const year = career?.season.season?.year;
	if (!career || !year) return players;
	const changes = lastChanges(state, year);
	const opening = new Map(
		career.content.content.players.map(({ id, level }) => [id, level]),
	);
	/** His level in the season before, or the one he started the career with. */
	const levelBefore = (id: string) =>
		career.development.get(id)?.levels.at(-2) ?? opening.get(id);
	return players.map((player) => {
		const own = !career.sacked && player.team === career.team;
		const report = {
			careerSeed: career.seed,
			userTeam: career.team,
			player: player.id,
			year,
			// Only top leagues are in the database until plan 11.
			knowledge: own ? 100 : initialKnowledge(1),
		};
		const changed = changes.get(player.id);
		const before = levelBefore(player.id);
		const development = {
			...agingIn(career, year, player),
			peak: peakRange(report, BASE_PEAK + AGE_ROLE_SHIFT[player.role]),
			...(changed &&
				before !== undefined && {
					last: { levelBefore: before, ...changed },
				}),
		};
		return { ...player, development };
	});
}
