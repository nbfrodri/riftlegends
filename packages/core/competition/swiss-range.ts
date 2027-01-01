import { type RankRange, union } from "./rank-range";
import type { SwissRow, SwissRules } from "./swiss";

// The places a team can still end at in a Swiss stage (#2232): its rounds are
// paired by balance as they come, so it follows balances, not teams.

/** A series left of a round. */
interface Pair {
	readonly a: string;
	readonly b: string;
}

type Balance = readonly [wins: number, losses: number];
/** A moment of a Swiss stage: the team's balance and the others', sorted. */
interface Field {
	readonly own: Balance;
	readonly rest: readonly Balance[];
}

const byBalance = (x: Balance, y: Balance) => y[0] - x[0] || x[1] - y[1];
const same = (x: Balance, y: Balance) => byBalance(x, y) === 0;

/** The same fields once, whatever way led to them. */
function distinct(fields: readonly Field[]) {
	const sorted = fields.map(({ own, rest }) => ({
		own,
		rest: [...rest].sort(byBalance),
	}));
	return [
		...new Map(sorted.map((field) => [JSON.stringify(field), field])).values(),
	];
}

const OWN = "own";
type Entry = Balance | typeof OWN;

/** Every way the series between `pairs` can end, on top of `field`. */
function play(field: Field, pairs: readonly (readonly [Entry, Entry])[]) {
	let ends = [field];
	for (const [x, y] of pairs) {
		const step = (end: Field, winner: Entry, loser: Entry): Field => {
			const next = (entry: Entry): Balance => {
				const [wins, losses] = entry === OWN ? end.own : entry;
				return entry === winner ? [wins + 1, losses] : [wins, losses + 1];
			};
			const others = [winner, loser].filter((entry) => entry !== OWN);
			return {
				own: others.length < 2 ? next(OWN) : end.own,
				rest: [...end.rest, ...others.map(next)],
			};
		};
		// Between two rivals on the same balance, who wins changes nothing.
		const alike = x !== OWN && y !== OWN && same(x, y);
		ends = distinct(
			ends.flatMap((end) =>
				alike ? [step(end, x, y)] : [step(end, x, y), step(end, y, x)],
			),
		);
	}
	return ends;
}

/**
 * Every way the next round can end. `pairSwissRound` pairs neighbours by
 * balance and leaves the last one out if they are odd; the team can be anyone
 * of those on its balance.
 */
function nextRound(
	field: Field,
	{ wins, losses }: Pick<SwissRules, "wins" | "losses">,
) {
	const active = ([won, lost]: Balance) => won < wins && lost < losses;
	const rivals = field.rest.filter(active);
	const out = field.rest.filter((balance) => !active(balance));
	const orders: Entry[][] = active(field.own)
		? Array.from({ length: rivals.length + 1 }, (_, at) => at)
				.filter((at) => {
					const [before, after] = [rivals[at - 1], rivals[at]];
					return (
						(!before || byBalance(before, field.own) <= 0) &&
						(!after || byBalance(field.own, after) <= 0)
					);
				})
				.map((at) => [...rivals.slice(0, at), OWN, ...rivals.slice(at)])
		: [rivals];
	return orders.flatMap((order) => {
		const pairs = Array.from(
			{ length: (order.length - (order.length % 2)) / 2 },
			(_, i) => [order[2 * i], order[2 * i + 1]] as [Entry, Entry],
		);
		const bye = order.length % 2 ? order.at(-1) : undefined;
		const rest = bye && bye !== OWN ? [...out, bye] : out;
		return play({ own: field.own, rest }, pairs);
	});
}

/**
 * The places `team` can end at in a Swiss stage: by series won and, with
 * `byLosses`, series lost. Anything else that ties is open.
 */
export function swissRange(
	team: string,
	{
		records,
		pending,
		roundsLeft,
		rules,
		byLosses,
	}: {
		readonly records: readonly SwissRow[];
		/** The series left of the round in play. */
		readonly pending: readonly Pair[];
		/** Rounds after it. */
		readonly roundsLeft: number;
		readonly rules: Pick<SwissRules, "wins" | "losses">;
		readonly byLosses: boolean;
	},
): RankRange {
	const balances = new Map(
		records.map(({ id, wins, losses }) => [id, [wins, losses] as Balance]),
	);
	const own = balances.get(team);
	if (!own) throw new RangeError(`${team} is not in the stage`);
	const entry = (id: string) =>
		id === team ? OWN : (balances.get(id) as Balance);
	const playing = new Set(pending.flatMap(({ a, b }) => [a, b]));
	const rest = [...balances].flatMap(([id, balance]) =>
		id === team || playing.has(id) ? [] : [balance],
	);
	let fields = play(
		{ own, rest },
		pending.map(({ a, b }) => [entry(a), entry(b)] as const),
	);
	for (let round = 0; round < roundsLeft; round++)
		fields = distinct(fields.flatMap((field) => nextRound(field, rules)));
	const compare = (x: Balance, y: Balance) =>
		byLosses ? byBalance(x, y) : y[0] - x[0];
	return fields
		.map(({ own, rest }): RankRange => {
			const above = rest.filter((other) => compare(other, own) < 0).length;
			const level = rest.filter((other) => compare(other, own) === 0).length;
			return { best: above + 1, worst: above + level + 1 };
		})
		.reduce(union);
}
