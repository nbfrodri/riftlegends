import {
	AGE_ROLE_SHIFT,
	type ContentDatabase,
	developedPlayers,
} from "@rift-legends/contracts";
import { developmentAge, roleMedianAges } from "../players/age";
import { initialKnowledge, peakRange } from "../scouting/knowledge";
import type { Career, CareerState } from "./career";

// How old the players of a career are in a season: the same age for what they
// are worth (plan 30) and for what the year makes of them (plan 16).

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
	const today = `${year}-01-15`;
	const medians = mediansOf(content.content.players, today);
	return developmentAge(player, today, medians);
}

/** The central peak used by scouting (S7), before role and personal shifts. */
const BASE_PEAK = 25;

type Player = Pick<
	ContentDatabase["players"][number],
	"id" | "team" | "role" | "birthDate"
>;

export function withDevelopment<P extends Player>(
	{ career, setup }: CareerState,
	players: readonly P[],
) {
	const year = career?.season.season?.year;
	if (!career || !year) return players;
	const rows = career.development.size ? setup.developed?.(year) : undefined;
	const changes = new Map(
		rows ? developedPlayers.parse(rows).map((p) => [String(p.player), p]) : [],
	);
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
		const row = changes.get(player.id);
		const development = {
			...(row
				? { age: row.age, estimated: !!row.estimated, changes: row.attributes }
				: agingIn(career, year, player)),
			peak: peakRange(report, BASE_PEAK + AGE_ROLE_SHIFT[player.role]),
		};
		return { ...player, development };
	});
}
