import { MAX_CONTRACT_YEARS, type MoneyRange } from "@rift-legends/contracts";
import type { BreakdownLine } from "../../club-ai/decide";
import { playerComponents } from "../../market/decision";
import { transferTerms } from "../../market/transfer";
import { valueRange } from "../../market/value-range";
import { clamp, idiv, max, roundHalfEven } from "../../math/int";
import {
	clubFor,
	contractOf,
	leagueValuing,
	type MarketState,
} from "../market-people";
import type { Appraised } from "../market-pursuit";
import { seenBy } from "../market-seen";
import { fairSalary } from "../market-value";

type Interest = "willing" | "persuadable" | "difficult";

export function searchTerms(eye: number) {
	if (eye <= 50)
		return {
			days: 14 - idiv(3 * eye, 50),
			count: 3,
			confidence: "unsure",
		} as const;
	const step = idiv(3 * ((eye - 1) % 25), 24);
	return eye <= 75
		? ({ days: 11 - step, count: 4, confidence: "fairlySure" } as const)
		: ({ days: 8 - step, count: 5, confidence: "sure" } as const);
}

const middle = (range: MoneyRange) => idiv(range.min + range.max, 2);

/** Only the order uses the scout's own estimate. Draw around the published
 * midpoint with public inputs, never a second observation of the exact value. */
function estimate(state: MarketState, own: Appraised, eye: number) {
	const { seen, player, club } = own;
	const center = middle(seen);
	const guessed = valueRange(
		{
			careerSeed: 0,
			userTeam: club,
			person: player.id,
			year: state.season.year,
			quality: eye,
		},
		{ value: center, parts: {} },
	);
	const bias = roundHalfEven((middle(guessed) - center) * (100 - eye), 100);
	return clamp(center + bias, seen.min, seen.max);
}

/** The best term on his card, with no attempt to predict his secret bar. */
function interest(state: MarketState, own: Appraised, usual: number): Interest {
	const { player, club, salary } = own;
	const situation = seenBy(state, player, usual);
	const here = clubFor(state, player, club);
	let best = Number.MIN_SAFE_INTEGER;
	for (let years = 1; years <= MAX_CONTRACT_YEARS; years++) {
		const lines = playerComponents(situation, { ...here, salary, years });
		best = max(
			best,
			lines.reduce((sum, line) => sum + line.points, 0),
		);
	}
	return best >= -2 ? "willing" : best >= -15 ? "persuadable" : "difficult";
}

interface Reason {
	readonly kind:
		| "upgrade"
		| "vacancy"
		| "free"
		| "listed"
		| "expiring"
		| "young";
	readonly value: number;
}

/** One valuation buys both the report and the option the scout weighs. */
export function assess(state: MarketState, own: Appraised, eye: number) {
	const { player, club, seen, fee, salary } = own;
	const { year } = state.season;
	const contract = player.team ? (contractOf(state, player.id) ?? null) : null;
	const priceAt = (value: number) => transferTerms(contract, year, value).price;
	const low = priceAt(seen.min);
	const high = priceAt(seen.max);
	const league = leagueValuing(state, player, club);
	const guess = estimate(state, own, eye);
	const usual = fairSalary(middle(seen), league);
	const report = {
		player: player.id,
		price: low === null || high === null ? null : { min: low, max: high },
		fee,
		salary,
		interest: interest(state, own, usual),
	};
	return {
		...own,
		fee: priceAt(guess) ?? 0,
		salary: max(own.minimumSalary, fairSalary(guess, league)),
		report,
		expires: contract?.untilSeason === year ? year : null,
	};
}

export function reasonsFor(
	own: ReturnType<typeof assess>,
	lines: readonly BreakdownLine[],
) {
	const reasons: Reason[] = [];
	const gain = lines.find(({ factor }) => factor === "level")?.points ?? 0;
	if (own.need === "vacancy")
		reasons.push({ kind: "vacancy", value: own.player.level });
	else if (gain > 0) reasons.push({ kind: "upgrade", value: gain });
	if (!own.player.team) reasons.push({ kind: "free", value: 0 });
	if (own.forSale) reasons.push({ kind: "listed", value: own.report.fee });
	if (own.expires) reasons.push({ kind: "expiring", value: own.expires });
	if (lines.some(({ factor }) => factor === "potential"))
		reasons.push({ kind: "young", value: own.age });
	return reasons.slice(0, 3);
}
