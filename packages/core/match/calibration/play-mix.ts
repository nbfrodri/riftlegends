import {
	isLanePlates,
	type MatchEvent,
	ROLES,
	type Side,
} from "@rift-legends/contracts";
import { idiv } from "../../math/int";
import {
	type IdentityTemplate,
	TEMPLATES,
	withIdentities,
} from "../fixtures/identities";
import { MATCH_CONTESTS, playEvents } from "../loop";
import { gameSecond } from "../player-state";
import { smallFight } from "../presence";
import { fullTeamsOf } from "./chases";
import { scenario } from "./scenarios";

const SIDES = ["blue", "red"] as const;
const EARLY = 14;
const FULL_TEAMS = { blue: ROLES, red: ROLES };

/** The plays K10 counts for a team: those it starts and what it takes. */
export const COUNTS = {
	/** Sieges of a lane it starts, from 15:00: the plates before it are not a play of its plan (#2028). */
	sieges: (e: MatchEvent, side: Side) =>
		e.kind === "siege" && !isLanePlates(e) && (e.initiator ?? e.side) === side,
	/** Full teams after laning, excluding small jungle fights. */
	fiveOnFive: (e: MatchEvent, side: Side) =>
		e.kind === "fight" &&
		e.minute > EARLY &&
		!e.down &&
		e.initiator === side &&
		!smallFight("fight", FULL_TEAMS, gameSecond(e.minute, e.second), e.zone),
	/** Top and bot turrets it takes, up to the base's. */
	sideTowers: (e: MatchEvent, side: Side) =>
		e.kind === "tower" &&
		e.side === side &&
		(e.zone === "lane-top" || e.zone === "lane-bot"),
	/** Dragons and the herald it takes before 14:00. */
	earlyObjectives: (e: MatchEvent, side: Side) =>
		(e.kind === "dragon" || e.kind === "herald") &&
		e.minute <= EARLY &&
		e.side === side,
};
type Count = keyof typeof COUNTS;

/** The middle value; between two, their mean. */
export function median(values: readonly number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = idiv(sorted.length - (sorted.length % 2), 2);
	const upper = sorted[middle] ?? 0;
	const lower = sorted.length % 2 ? upper : (sorted[middle - 1] ?? 0);
	return (lower + upper) / 2;
}

/**
 * The median of each count of a team of `identity`, but the mean of its side
 * turrets and of the fights of both with the teams full (`fullTeams`), against a team without an
 * identity over `perSide` games on each side: same seeds, attributes and rival
 * for every identity, so two of them differ only by their composition (K10).
 */
export function playMix(
	identity: keyof typeof TEMPLATES,
	perSide: number,
	from = 0,
): Record<Count | "fullTeams", number> {
	const mine: IdentityTemplate = TEMPLATES[identity];
	const games = SIDES.flatMap((side) =>
		Array.from({ length: perSide }, (_, i) => {
			const base = scenario(0, from + i, "control");
			const setup =
				side === "blue"
					? withIdentities(base, mine, TEMPLATES.none)
					: withIdentities(base, TEMPLATES.none, mine);
			const { state, events } = playEvents(setup, MATCH_CONTESTS);
			return { side, events, fullTeams: fullTeamsOf(state, events) };
		}),
	);
	const counts = (count: Count) =>
		games.map(
			({ side, events }) => events.filter((e) => COUNTS[count](e, side)).length,
		);
	const of = (count: Count) => median(counts(count));
	const mean = (values: readonly number[]) =>
		values.reduce((sum, value) => sum + value, 0) / values.length;
	return {
		sieges: of("sieges"),
		fiveOnFive: of("fiveOnFive"),
		/** The mean, as the pros' (#2028): the median jumps a whole turret. */
		sideTowers: mean(counts("sideTowers")),
		earlyObjectives: of("earlyObjectives"),
		/** The mean of the fights with both teams full, whoever starts them. */
		fullTeams: mean(games.map((game) => game.fullTeams)),
	};
}
