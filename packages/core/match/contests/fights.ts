import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { min } from "../../math";
import { pick, shuffle, weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import { attribute, type Engagement } from "../attribution/attribute";
import { fightVictims } from "../attribution/victim";
import { KILL_BASE } from "../attribution/weights";
import { aliveRoles, gameSecond } from "../player-state";
import { type MatchState, other } from "../state";
import { windowBoost } from "../ultimates";
import { type Contest, roll } from "./contest";
import { edge, MID_GAME, outcome } from "./edge";
import { fightPace } from "./fight-pace";
import { FIRST_FIGHT_MINUTE, phaseShape } from "./fight-rate";
import { kill } from "./lane";
import { earlyScore, exchangeChance, winnerDeaths } from "./trades";

const TEMPO_CHANCE = { slow: 1300, balanced: 2200, fast: 3200 } as const;
const PITS: ReadonlySet<string> = new Set(["dragon-pit", "baron-pit"]);
/** Percent of the base fight chance at full teams; the shorthanded fights it removes. */
const FULL_TEAM_BOOST = 145;
const ZONES = [
	"jungle-blue-top",
	"jungle-blue-bot",
	"jungle-red-top",
	"jungle-red-bot",
	"dragon-pit",
	"baron-pit",
] as const;
/**
 * Weight, per 10,000, of each of `ZONES` for a fight before 14:00 (D1, user
 * 13-12): of the deaths of the pros' early fights off the lanes, 30.2 % fall
 * in a jungle quadrant (1,721 timelines of 2026); the rest, in the river,
 * the lanes and the pits, go to the pits, since the map has no river. From
 * 14:00 every zone is as likely as the others.
 */
const EARLY_ZONE_WEIGHTS = [755, 755, 755, 755, 3490, 3490] as const;

/** Where a fight at second `now` is played. */
const zoneAt = (rng: Rng, now: number) =>
	now < MID_GAME * 60
		? (ZONES[weighted(rng, EARLY_ZONE_WEIGHTS)] as (typeof ZONES)[number])
		: pick(rng, ZONES);

function extraKills(state: MatchState, defended: Side, rng: Rng) {
	const { blue, red } = state.context;
	const chance = exchangeChance(
		blue.aggression + red.aggression,
		state.context[defended].positioning,
	);
	let kills = 0;
	for (let i = 1; i < ROLES.length; i++) {
		if (roll(rng, chance)) kills++;
	}
	return kills;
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
	first: number,
	pool: {
		/** Who is up at this place in the fight. */
		killers: (index: number) => readonly Role[];
		/** Who may assist the kill at this place in the fight. */
		helpers: (index: number) => readonly Role[];
	},
	streaker?: Role,
) {
	shuffle(rng, ROLES);
	return victims.map((victim, index) => {
		pick(rng, ROLES);
		pick(rng, ROLES.slice(1));
		const drawn = attribute(
			state,
			side,
			engagement,
			{ contest: FIGHT_ID, event: 0, kill: first + index },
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
		return kill(state, side, killer, victim, assists);
	});
}

const FIGHT_ID = CONTEST_IDS.fight;

/** Chance per 10,000 that a fight won 5–0 or 4–0 is one player's rampage (K18). */
const RAMPAGE_CHANCE = { 4: 700, 5: 1800 } as const;
/** Slot of the rampage draws in the attribution stream, past every kill slot. */
const RAMPAGE_SLOT = 99;
/**
 * Pro pentakills by role, per mille (Leaguepedia, 277 pentas in 13,607 games
 * of 2021–2025): the ADC is two thirds of them and the support has none.
 */
const RAMPAGE_SHARE: Readonly<Record<Role, number>> = {
	top: 79,
	jungle: 76,
	mid: 177,
	bot: 668,
	support: 5,
};

/** Who rampages, if anyone: drawn from the attribution stream by kill weight. */
function rampage(
	state: MatchState,
	side: Side,
	won: number,
	alive: readonly Role[],
): Role | undefined {
	if (won !== 4 && won !== 5) return undefined;
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.matchAttribution,
			game,
			state.minute,
			FIGHT_ID,
			0,
			RAMPAGE_SLOT,
		),
	);
	if (!roll(rng, RAMPAGE_CHANCE[won])) return undefined;
	const weights = state.context[side].attribution;
	// The pro share of rampages by role, bent by the team's own kill factors
	// (archetype and attributes): `kill / KILL_BASE` is that factor alone.
	const odds = ROLES.map((role) =>
		alive.includes(role)
			? RAMPAGE_SHARE[role] * (weights[role].kill / KILL_BASE[role])
			: 0,
	);
	return ROLES[weighted(rng, odds)];
}

/** A player who died up to this many seconds before a kill still assists it. */
export const ASSIST_WINDOW = 10;

/**
 * Chance, per 10,000, that a fight starts at `now`, from 2:00 with the pros'
 * rhythm by phase (`phaseShape`). Nobody starts one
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
	const chance =
		(frequency * present * present * FULL_TEAM_BOOST * phaseShape(now)) /
		(ROLES.length * ROLES.length * 100 * 10_000);
	const boost = windowBoost(state, now);
	const rise = boost.blue + boost.red;
	// Level sides keep the chance as it was, to the last bit.
	return rise > 0 ? (chance * (100 + rise)) / 100 : chance;
}

export const FIGHT_CONTEST: Contest = {
	id: FIGHT_ID,
	due: (state) => state.minute >= FIRST_FIGHT_MINUTE,
	resolve(state, rng, second) {
		const { rules } = state.context;
		const now = gameSecond(state.minute, second);
		if (!roll(rng, fightChance(state, now))) return [];

		// A fight in the jungle before 20:00 is small (#908), so the edge needs
		// the zone, the draw after the winner's: read ahead on a copy, every
		// draw stays where it was (C1).
		const ahead = rng.clone();
		roll(ahead, 0);
		const result = edge(state, "fight", {}, undefined, now, zoneAt(ahead, now));
		const winner = roll(rng, result.blue) ? "blue" : "red";
		const loser = other(winner);
		const zone = zoneAt(rng, now);
		const at = now;
		const up = {
			winner: aliveRoles(state, winner, at),
			loser: aliveRoles(state, loser, at),
		};
		const drawn = 1 + extraKills(state, loser, rng);
		// The winner's own draw is still taken and dropped: what it loses comes
		// from the pros, on its own stream (plan 45, #1396).
		extraKills(state, winner, rng);
		// A fight needs someone up on each side; nobody dies twice.
		if (up.winner.length === 0 || up.loser.length === 0) return [];
		// Before 14:00 the score is the pros' early skirmishes (K20); after,
		// the winner loses as in the pros' fights with `won` lost, even ones
		// included.
		const early = now < MID_GAME * 60 ? earlyScore(state, second) : undefined;
		const won = min(early?.won ?? drawn, up.loser.length);
		// The winner never loses more than it takes, nor its last player up.
		const lost = min(
			min(early?.lost ?? winnerDeaths(state, winner, won, second), won),
			up.winner.length - 1,
		);
		// A team fight is at an objective pit or leaves four or more dead.
		const engagement: Engagement =
			PITS.has(zone) || won + lost >= 4
				? { kind: "teamfight" }
				: { kind: "skirmish" };
		const slot = (kill: number) => ({ contest: FIGHT_ID, event: 0, kill });
		// The winner's deaths are the loser's kills 0 to `lost`, the loser's
		// deaths the winner's kills after them.
		const victims = {
			winner: fightVictims(state, slot(0), up.winner, lost),
			loser: fightVictims(state, slot(lost), up.loser, won),
		};
		const standing = up.winner.filter((role) => !victims.winner.includes(role));
		const streaker = rampage(state, winner, won, standing);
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
			0,
			pools("loser", places.winner),
		);
		const wonKills = casualties(
			state,
			winner,
			victims.loser,
			rng,
			engagement,
			lost,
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
				zone,
				second,
				kills,
				gold:
					winner === "blue"
						? { blue: wonGold, red: lostGold }
						: { blue: lostGold, red: wonGold },
				...outcome(result, winner),
			},
		];
	},
};

/** Places in the fight of the winner's deaths and of the loser's, in order. */
function placesOf(winnerDies: readonly boolean[]) {
	const places = { winner: [] as number[], loser: [] as number[] };
	winnerDies.forEach((winnerDied, place) => {
		places[winnerDied ? "winner" : "loser"].push(place);
	});
	return places;
}
