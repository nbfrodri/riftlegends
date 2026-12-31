import type { PlayerNeed } from "@rift-legends/contracts";
import { max, min } from "../../math/int";
import { closedTo } from "../market-calendar";
import { type MarketState, playsIn } from "../market-people";
import { purseFor, pursuerFor } from "../market-pursuit";
import { rankPursuits } from "../market-ranking";
import { squadsOf } from "../market-squads";
import type { Purse } from "../market-talks";
import { reasonsIn } from "./reasons";
import { type Assessed, assess, searchTerms } from "./report";

export type { PlayerNeed };

type Limits = Omit<PlayerNeed, "role" | "profile">;

type Candidate = Assessed["report"] & {
	reasons: ReturnType<ReturnType<typeof reasonsIn>>;
};

type Club = Assessed["player"]["team"];
type Listed = { club: Club; candidate: Candidate };

/** A single player's shortfall. Never combine the fee of one with the
 * salary of another: the suggested change must actually find someone. */
function shortfall({ player, age, report }: Assessed, limits: Limits) {
	return {
		...(age > limits.maxAge && { maxAge: age }),
		...(player.level < limits.minLevel && { minLevel: player.level }),
		...(report.fee > limits.transfers && { transfers: report.fee }),
		...(report.salary > limits.wages && { wages: report.salary }),
	};
}

const fits = (own: Assessed, limits: Limits) =>
	!Object.keys(shortfall(own, limits)).length;

function nearer(a: Partial<Limits>, b: Partial<Limits>) {
	return (
		Object.keys(a).length - Object.keys(b).length ||
		(a.transfers ?? 0) + (a.wages ?? 0) - (b.transfers ?? 0) - (b.wages ?? 0) ||
		(a.maxAge ?? 0) - (b.maxAge ?? 0) ||
		(b.minLevel ?? 0) - (a.minLevel ?? 0)
	);
}

/** What keeps out everyone in `out`: a slot, if somebody fits but for it, or
 * the nearest change. An import who is also too dear needs two, so he gives none. */
function limitOf(out: readonly Assessed[], limits: Limits) {
	const imports = out.filter(({ overSlots }) => overSlots);
	if (imports.some((own) => fits(own, limits))) return "importSlots" as const;
	const [nearest] = out
		.filter(({ overSlots }) => !overSlots)
		.map((own) => shortfall(own, limits))
		.sort(nearer);
	return nearest ?? ("noMatch" as const);
}

function select(
	state: MarketState,
	wanted: Assessed[],
	need: PlayerNeed,
	purse: Purse,
	count: number,
) {
	const limits = {
		...need,
		transfers: min(need.transfers, purse.transfers),
		wages: min(need.wages, purse.wages),
	};
	const candidates: Listed[] = [];
	const difficult: Listed[] = [];
	const out: Assessed[] = [];
	const reasonsFor = reasonsIn(state, wanted);
	const isClosed = closedTo(state.season, state.career.team, state.day);
	const signableFirst = <T>(all: readonly T[], clubOf: (one: T) => Club) => [
		...all.filter((one) => !isClosed(clubOf(one))),
		...all.filter((one) => isClosed(clubOf(one))),
	];
	const ranked = signableFirst(
		rankPursuits(wanted, purse, need.profile, "player"),
		({ own }) => own.player.team,
	);
	for (const { own, score } of ranked) {
		const reasons = reasonsFor(own, score.lines);
		if (!reasons.length) continue;
		if (own.overSlots || !fits(own, limits)) {
			out.push(own);
			continue;
		}
		const list = own.report.interest === "difficult" ? difficult : candidates;
		list.push({ club: own.player.team, candidate: { ...own.report, reasons } });
		if (candidates.length === count) break;
	}
	candidates.push(...difficult.slice(0, max(0, 3 - candidates.length)));
	const limit = candidates.length ? null : limitOf(out, limits);
	return {
		candidates: signableFirst(candidates, ({ club }) => club).map(
			({ candidate }) => candidate,
		),
		limit,
	};
}

/** Plan 58, L1–L8 and L10. A delivered report also excludes new signings (E3). */
export function searchPlayers(
	state: MarketState,
	need: PlayerNeed,
	eye: number,
	available: (id: Assessed["report"]["player"]) => boolean = () => true,
) {
	const { count, ...terms } = searchTerms(eye);
	const { team } = state.career;
	const squads = squadsOf(state);
	const squad = squads.clubs.get(team);
	const purse = purseFor(state, team, 0);
	if (!squad || !purse)
		return { ...terms, candidates: [], limit: "noMatch" } as const;
	if (purse.rosterSpots < 1)
		return { ...terms, candidates: [], limit: "squadFull" } as const;
	const starter = squad.starters.get(need.role);
	const pursuit = pursuerFor(state, squad, new Map());
	const wanted: Assessed[] = [];
	for (const player of squads.byRole.get(need.role) ?? []) {
		if (
			player.team === team ||
			!playsIn(state, player) ||
			!available(player.id)
		)
			continue;
		const own = pursuit(
			player,
			starter ? "weakness" : "vacancy",
			starter?.level ?? squad.level,
		);
		wanted.push(assess(state, own, eye));
	}
	return { ...terms, ...select(state, wanted, need, purse, count) };
}
