import type { BreakdownLine } from "../../club-ai/decide";
import { ceilDiv, idiv } from "../../math/int";
import type { MarketState } from "../market-people";
import { lastSplitOf } from "../request-thresholds";
import type { Assessed } from "./report";

// Why a candidate is in the list (plan 58, L5): each reason comes from the
// breakdown or from a public fact, with its figure.

/**
 * The most useful first, whatever the profile: what he gives the squad, what
 * makes him easy to sign now, what he saves and, last, what only hints that he
 * is worth a look.
 */
const REASONS = [
	/** Nobody plays there: his level. */
	"vacancy",
	/** Levels above the starter. */
	"upgrade",
	"free",
	/** The season his contract ends. */
	"expiring",
	/** What his club would ask. */
	"listed",
	/** Per cent below the others of his level. */
	"cheaper",
	/** His age, while he still improves. */
	"young",
	/** Per cent of the last split's series he sat out. */
	"benched",
	/** What going back to his region weighs for him, in points. */
	"home",
] as const;
type ReasonKind = (typeof REASONS)[number];
interface Reason {
	readonly kind: ReasonKind;
	readonly value: number;
}

/** What fits in a row of the list. */
const MAX_REASONS = 3;
/** Below these others of his level there is nothing to compare. */
const LEAST_OTHERS = 3;
/** Per cent: a smaller difference is no bargain. */
const LEAST_SAVING = 20;

/** Per cent he costs below the middle one of the others of his level. */
function savings(pool: readonly Assessed[]) {
	const costs = new Map<number, number[]>();
	const costOf = ({ report }: Assessed) => report.fee + report.salary;
	for (const own of pool) {
		const { level } = own.player;
		const same = costs.get(level);
		if (same) same.push(costOf(own));
		else costs.set(level, [costOf(own)]);
	}
	for (const same of costs.values()) same.sort((a, b) => a - b);
	return (own: Assessed) => {
		const same = costs.get(own.player.level) ?? [];
		// Whoever costs less than it comes before, so it is the others' middle.
		const middle = same[idiv(same.length, 2)];
		return middle && same.length > LEAST_OTHERS
			? idiv((middle - costOf(own)) * 100, middle)
			: 0;
	};
}

/** Per cent of the last split he sat out, reading each club's series once. */
function absences({ career, season, day }: MarketState) {
	const clubs = new Map<string, ReturnType<typeof lastSplitOf>>();
	return ({ id, team }: Assessed["player"]) => {
		// His club's last split says nothing of whoever has just arrived.
		if (team === null || career.market.joined[id] === season.year) return 0;
		const split = clubs.get(team) ?? lastSplitOf(season, team, day);
		clubs.set(team, split);
		const { played, series } = split(id);
		return played * 2 < series ? ceilDiv((series - played) * 100, series) : 0;
	};
}

/** The reasons in favour of anyone in `pool`, at most three. */
export function reasonsIn(state: MarketState, pool: readonly Assessed[]) {
	const savingOf = savings(pool);
	const absenceOf = absences(state);
	return (own: Assessed, lines: readonly BreakdownLine[]): Reason[] => {
		const { player, need, report, expires, forSale, home } = own;
		const vacant = need === "vacancy";
		const gain = lines.find(({ factor }) => factor === "level")?.points ?? 0;
		const saving = savingOf(own);
		const absence = absenceOf(player);
		const grows = lines.some(({ factor }) => factor === "potential");
		const figures: Record<ReasonKind, number | false | null> = {
			vacancy: vacant && player.level,
			upgrade: !vacant && gain > 0 && gain,
			free: player.team === null && 0,
			expiring: expires,
			listed: forSale && report.fee,
			// That a free agent costs no transfer is already said.
			cheaper: player.team !== null && saving >= LEAST_SAVING && saving,
			young: grows && own.age,
			benched: absence > 0 && absence,
			home: home > 0 && home,
		};
		return REASONS.flatMap((kind) => {
			const value = figures[kind];
			return typeof value === "number" ? [{ kind, value }] : [];
		}).slice(0, MAX_REASONS);
	};
}
