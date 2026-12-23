import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { min } from "../../math";
import { pick, shuffle } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import type { Rng } from "../../rng/streams";
import { attribute, type Engagement } from "../attribution/attribute";
import { meleeSupport, withMarks } from "../attribution/champion-weights";
import { fightVictims } from "../attribution/victim";
import type { MatchCause } from "../cause-keys";
import { withKills } from "../events";
import { fightInitiator, plannedChance } from "../initiative";
import { MID_GAME } from "../phase";
import { aliveRoles, gameSecond } from "../player-state";
import { type MatchState, other } from "../state";
import { windowBoost } from "../ultimates";
import { type Contest, type ContestEvent, roll } from "./contest";
import { edge, outcome } from "./edge";
import { fightPace } from "./fight-pace";
import { FIRST_FIGHT_MINUTE, fightShape } from "./fight-rate";
import { fightZone } from "./fight-zone";
import { kill } from "./lane";
import { objectiveUp } from "./objectives";
import { rampage } from "./rampage";
import { earlyScore, phaseScore } from "./trades";

const TEMPO_CHANCE = { slow: 1300, balanced: 2200, fast: 3200 } as const;
const PITS: ReadonlySet<string> = new Set(["dragon-pit", "baron-pit"]);
/** Percent of the base fight chance at full teams; the shorthanded fights it removes. */
const FULL_TEAM_BOOST = 145;
/**
 * Share, per 10,000, of the fights from 14:00 that left two or more dead
 * when the base chance was set to the pros' rate of those fights (#1465):
 * the loser lost 1 + Binomial(4, 37.4 %), the exchange chance at the real
 * players' style, and the winner as the pros with that many lost, so 13.6 %
 * ended 1–0. Since #1471 every fight from 14:00 leaves two or more dead (the
 * pros' scores of its phase), so it comes this much less often: the pros'
 * rate of those fights stays.
 */
const TWO_OR_MORE = 8641;
/**
 * The draws of the exchange of kills the fights made before the pros'
 * scores (#1396, #1471): eight rolls, taken and dropped, so the rest of the
 * fight draws what it always drew (plan 08, R4).
 */
function dropExchange(rng: Rng) {
	for (let i = 0; i < 2 * (ROLES.length - 1); i++) roll(rng, 0);
}

/**
 * The kills by `side` of these `victims`, drawn by role on their own stream
 * (#1227); who scores and who assists comes from the attribution stream
 * (issue #346), among the `killers` up at that kill and the `helpers`.
 * The draws that used to pick the victims, the killer and the assistant are
 * still taken and dropped, so the rest of the contest draws what it always
 * drew (plan 08, R4).
 */
function casualties(
	state: MatchState,
	side: Side,
	victims: readonly Role[],
	rng: Rng,
	engagement: Engagement,
	/** The contest of the fight and the place of the first of these kills in it. */
	{ contest, first }: { readonly contest: number; readonly first: number },
	pool: {
		/** Who is up at this place in the fight. */
		killers: (index: number) => readonly Role[];
		/** Who may assist the kill at this place in the fight. */
		helpers: (index: number) => readonly Role[];
	},
	streaker?: Role,
) {
	shuffle(rng, ROLES);
	// Each kill of the side counts for who takes its next one (#1927).
	let counted = state;
	return victims.map((victim, index) => {
		pick(rng, ROLES);
		pick(rng, ROLES.slice(1));
		const drawn = attribute(
			counted,
			side,
			engagement,
			{ contest, event: 0, kill: first + index },
			pool.killers(index),
			pool.helpers(index),
		);
		// A rampage: one player takes every kill of the winning side.
		const { killer, assists } = streaker
			? {
					killer: streaker,
					assists: drawn.assists.filter((role) => role !== streaker),
				}
			: drawn;
		const done = kill(state, side, killer, victim, assists);
		counted = withKills(counted, [done.killer]);
		return done;
	});
}

/** The objectives a team fights for (#355). */
const CONTESTED = ["dragon", "herald", "baron", "elder"] as const;
const FIGHT_ID = CONTEST_IDS.fight;

/** A player who died up to this many seconds before a kill still assists it. */
export const ASSIST_WINDOW = 10;

/**
 * Chance, per 10,000, that a fight starts at `now`, from 2:00 with the pros'
 * rhythm by phase, and after an inhibitor falls (`fightShape`, #1848). Nobody starts one
 * shorthanded: it follows the side with fewer players up, over the base tuned
 * for full teams (`FULL_TEAM_BOOST`). The side with more ultimates ready looks
 * for it more often (#339).
 */
export function fightChance(state: MatchState, now: number) {
	const { blue, red } = state.context;
	const frequency =
		(TEMPO_CHANCE[blue.strategy.tempo] + TEMPO_CHANCE[red.strategy.tempo]) / 2;
	const present = min(
		aliveRoles(state, "blue", now).length,
		aliveRoles(state, "red", now).length,
	);
	// The pros' rhythm: fewer fights before 14:00 and more after 25:00 (#1465).
	const level = now < MID_GAME * 60 ? 10_000 : TWO_OR_MORE;
	const chance =
		(frequency *
			present *
			present *
			FULL_TEAM_BOOST *
			fightShape(state, now) *
			level) /
		(ROLES.length * ROLES.length * 100 * 10_000 * 10_000);
	const boost = windowBoost(state, now);
	const rise = boost.blue + boost.red;
	// Level sides keep the chance as it was, to the last bit.
	return rise > 0 ? (chance * (100 + rise)) / 100 : chance;
}

/** The play a fight is for the game plans: with an objective up or not. */
export const fightPlay = (state: MatchState, now: number) =>
	CONTESTED.some((kind) => objectiveUp(state, kind, now))
		? "objectiveFight"
		: "fight";

export const FIGHT_CONTEST: Contest = {
	id: FIGHT_ID,
	due: (state) => state.minute >= FIRST_FIGHT_MINUTE,
	resolve(state, rng, second) {
		const now = gameSecond(state.minute, second);
		const play = fightPlay(state, now);
		return roll(rng, plannedChance(state, play, fightChance(state, now)))
			? fightAt(state, rng, second)
			: [];
	},
};

/** What sets a fight at the base of a siege of the nexus apart (#1951). */
interface FightPlace {
	/** Its contest, which keys who kills whom. */
	readonly id: (typeof CONTEST_IDS)["fight" | "baseFight"];
	/** Where it is fought; without it, drawn. */
	readonly zone?: ContestEvent["zone"];
	/** Marks of no points that say why it was fought. */
	readonly marks: readonly MatchCause[];
}

/** The fight at `second` of the minute, or none with a side without players up. */
export function fightAt(
	state: MatchState,
	rng: Rng,
	second: number,
	{ id, zone: place, marks }: FightPlace = { id: FIGHT_ID, marks: [] },
): ContestEvent[] {
	const { rules } = state.context;
	const now = gameSecond(state.minute, second);

	// A fight in the jungle before 20:00 is small (#908), so the edge needs
	// the zone, the draw after the winner's: read ahead on a copy, every
	// draw stays where it was (C1).
	const ahead = rng.clone();
	roll(ahead, 0);
	const result = edge(
		state,
		"fight",
		{},
		undefined,
		now,
		place ?? fightZone(ahead, now),
	);
	const winner = roll(rng, result.blue) ? "blue" : "red";
	const loser = other(winner);
	const drawn = fightZone(rng, now);
	const zone = place ?? drawn;
	const at = now;
	const up = {
		winner: aliveRoles(state, winner, at),
		loser: aliveRoles(state, loser, at),
	};
	dropExchange(rng);
	// A fight needs someone up on each side; nobody dies twice.
	if (up.winner.length === 0 || up.loser.length === 0) return [];
	// The score is the pros', on its own stream: their early skirmishes
	// before 14:00 (K20), their fights of its phase after (#1471).
	const score =
		now < MID_GAME * 60
			? earlyScore(state, second)
			: phaseScore(state, winner, second, now);
	const won = min(score.won, up.loser.length);
	// The winner never loses more than it takes, nor its last player up.
	const lost = min(min(score.lost, won), up.winner.length - 1);
	// A team fight is at an objective pit or leaves four or more dead.
	const engagement: Engagement =
		PITS.has(zone) || won + lost >= 4
			? { kind: "teamfight" }
			: { kind: "skirmish" };
	const slot = (kill: number) => ({ contest: id, event: 0, kill });
	// The winner's deaths are the loser's kills 0 to `lost`, the loser's
	// deaths the winner's kills after them.
	const victims = {
		winner: fightVictims(state, winner, slot(0), up.winner, lost),
		loser: fightVictims(state, loser, slot(lost), up.loser, won),
	};
	const standing = up.winner.filter((role) => !victims.winner.includes(role));
	const streaker = rampage(state, winner, won, standing, id);
	const pace = fightPace(state, won, lost, second, {
		streak: streaker !== undefined,
		ace: won === up.loser.length,
	});
	const places = placesOf(pace.winnerDies);
	const time = (place: number) => pace.times[place] as number;
	/** Who of `side` is up, or fell at most `window` seconds before, at `place`. */
	const upAt = (side: "winner" | "loser", place: number, window: number) =>
		up[side].filter((role) => {
			const died = places[side][victims[side].indexOf(role)];
			return (
				died === undefined ||
				died > place ||
				(window >= 0 && time(place) - time(died) <= window)
			);
		});
	/** Who scores and who assists the kill at `place`, of `side`. */
	const pools = (side: "winner" | "loser", deaths: readonly number[]) => ({
		killers: (index: number) => upAt(side, deaths[index] as number, -1),
		helpers: (index: number) =>
			upAt(side, deaths[index] as number, ASSIST_WINDOW),
	});
	const lostKills = casualties(
		state,
		loser,
		victims.winner,
		rng,
		engagement,
		{ contest: id, first: 0 },
		pools("loser", places.winner),
	);
	const wonKills = casualties(
		state,
		winner,
		victims.loser,
		rng,
		engagement,
		{ contest: id, first: lost },
		pools("winner", places.loser),
		streaker,
	);
	// In the order they fell, each at its second.
	const kills = pace.winnerDies.map((winnerDied, place) => {
		const list = winnerDied ? lostKills : wonKills;
		const deaths = winnerDied ? places.winner : places.loser;
		const fell = list[deaths.indexOf(place)] as ReturnType<typeof kill>;
		return { ...fell, fightSecond: time(place) };
	});
	const { kill: killGold, assist } = rules.economy;
	const wonGold = won * (killGold + assist);
	const lostGold = lost * (killGold + assist);
	return [
		{
			kind: "fight",
			side: winner,
			initiator: fightInitiator(state, result.blue),
			zone,
			second,
			kills,
			gold:
				winner === "blue"
					? { blue: wonGold, red: lostGold }
					: { blue: lostGold, red: wonGold },
			...withMarks(outcome(result, winner), [
				...meleeSupport(state, loser, victims.loser),
				...marks,
			]),
		},
	];
}

/** Places in the fight of the winner's deaths and of the loser's, in order. */
function placesOf(winnerDies: readonly boolean[]) {
	const places = { winner: [] as number[], loser: [] as number[] };
	winnerDies.forEach((winnerDied, place) => {
		places[winnerDied ? "winner" : "loser"].push(place);
	});
	return places;
}
