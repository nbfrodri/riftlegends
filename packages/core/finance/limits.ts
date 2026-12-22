import {
	type LeagueRules,
	type Money,
	money,
	type PlayerContract,
	type StaffContract,
} from "@rift-legends/contracts";
import { assertSafeInteger, max } from "../math/int";

/** Money already moved this season. Only a sale brings money in. */
interface MoneyMove {
	readonly kind: "transfer" | "buyout" | "sale" | "release";
	readonly amount: Money;
}

/** `contract` is what the club offers. A free agent and a renewal cost no fee. */
export type MarketOffer =
	| {
			readonly kind: "transfer" | "buyout";
			readonly contract: PlayerContract;
			readonly fee: Money;
	  }
	| { readonly kind: "sign" | "renew"; readonly contract: PlayerContract };

type Contract = PlayerContract | StaffContract;

/** One club's finances in a season, the same for the user and the AI (L5). */
export interface ClubFinances {
	/** Contracts that ended before it no longer count. */
	readonly season: number;
	readonly rules: Pick<
		LeagueRules,
		"minimumSalary" | "salaryCap" | "maxRosterSize"
	>;
	/** The two limits the board set for the season (`clubBudget`). */
	readonly transferBudget: Money;
	readonly wageCap: Money;
	readonly moves: readonly MoneyMove[];
	/** Players and staff of the club, without its academy: both wages count. */
	readonly contracts: readonly Contract[];
	/**
	 * Those of its academy, empty without one: whoever is in the team that
	 * `academies.json` links to the club. Their wages count towards the board's
	 * cap, not towards the league's (plan 53 §4.4).
	 */
	readonly academy: readonly Contract[];
	/** Unanswered offers, at most one per player. They reserve money (D3). */
	readonly pending: readonly MarketOffer[];
}

/** The limit an operation breaks and by how much: dollars, or players. */
type LimitRefusal =
	| {
			readonly ok: false;
			readonly code: "over-budget" | "over-wage-cap";
			readonly by: Money;
	  }
	| {
			readonly ok: false;
			readonly code: "league-rule";
			readonly rule: "minimumSalary" | "salaryCap" | "maxRosterSize";
			readonly by: number;
	  };

type LimitResult =
	{ readonly ok: true; readonly club: ClubFinances } | LimitRefusal;

function sum(amounts: readonly number[]) {
	return amounts.reduce((total, amount) => {
		assertSafeInteger(total + amount);
		return total + amount;
	}, 0);
}

function feeOf(offer: MarketOffer) {
	return "fee" in offer ? money.parse(offer.fee) : 0;
}

function playerIn(
	contracts: readonly Contract[],
	season: number,
	player: string,
) {
	return contracts.find(
		(contract): contract is PlayerContract =>
			"player" in contract &&
			contract.player === player &&
			contract.untilSeason >= season,
	);
}

const contractOf = (club: ClubFinances, player: string) =>
	playerIn(club.contracts, club.season, player);

function currentContract(club: ClubFinances, player: string) {
	const contract = contractOf(club, player);
	if (!contract) throw new RangeError(`${player} has no contract here`);
	return contract;
}

/** Ends an offer without a deal: declined, withdrawn or lapsed. */
export function cancelOffer(club: ClubFinances, player: string): ClubFinances {
	return {
		...club,
		pending: club.pending.filter((offer) => offer.contract.player !== player),
	};
}

function withoutPlayer(club: ClubFinances, player: string): ClubFinances {
	return {
		...cancelOffer(club, player),
		contracts: club.contracts.filter(
			(contract) => !("player" in contract && contract.player === player),
		),
	};
}

/**
 * What the club can still commit. Wages go negative if the cap fell (P6).
 * `leagueWages` is undefined in a league without a cap.
 */
export function limitsLeft(club: ClubFinances) {
	const { rules, pending } = club;
	const current = (contracts: readonly Contract[]) =>
		contracts.filter((c) => c.untilSeason >= club.season);
	const inForce = current(club.contracts);
	const newcomers = pending.filter(
		(offer) => !contractOf(club, offer.contract.player),
	);
	// Until he answers a renewal, the player may stay on his current wage.
	const reservedWages = pending.map(({ contract }) =>
		max(0, contract.salary - (contractOf(club, contract.player)?.salary ?? 0)),
	);
	const wages = sum([...inForce.map((c) => c.salary), ...reservedWages]);
	const academyWages = sum(current(club.academy).map((c) => c.salary));
	const players = inForce.filter((c) => "player" in c).length;
	return {
		transfers: sum([
			club.transferBudget,
			...club.moves.map(({ kind, amount }) =>
				kind === "sale" ? amount : -amount,
			),
			...pending.map((offer) => -feeOf(offer)),
		]),
		wages: sum([club.wageCap, -wages, -academyWages]),
		leagueWages:
			rules.salaryCap === undefined ? undefined : rules.salaryCap - wages,
		rosterSpots: rules.maxRosterSize - players - newcomers.length,
	};
}

function leagueRefusal(
	rules: ClubFinances["rules"],
	salary: Money,
	left: ReturnType<typeof limitsLeft>,
): LimitRefusal | null {
	const excesses = [
		["minimumSalary", rules.minimumSalary - salary],
		["salaryCap", sum([salary, -(left.leagueWages ?? salary)])],
		["maxRosterSize", 1 - left.rosterSpots],
	] as const;
	const broken = excesses.find(([, by]) => by > 0);
	if (!broken) return null;
	const [rule, by] = broken;
	return { ok: false, code: "league-rule", rule, by };
}

function assertPossible(club: ClubFinances, { kind, contract }: MarketOffer) {
	if (contract.untilSeason < club.season)
		throw new RangeError("Cannot offer an expired contract");
	const employed = contractOf(club, contract.player) !== undefined;
	const inAcademy = playerIn(club.academy, club.season, contract.player);
	if (inAcademy || employed !== (kind === "renew"))
		throw new RangeError(`Cannot ${kind} ${contract.player}`);
}

/** Null when the offer fits, whatever the player's earlier offer reserved. */
function refusal(club: ClubFinances, offer: MarketOffer): LimitRefusal | null {
	assertPossible(club, offer);
	const salary = money.parse(offer.contract.salary);
	// As if he were not here: his new terms replace the old ones.
	const left = limitsLeft(withoutPlayer(club, offer.contract.player));
	const league = leagueRefusal(club.rules, salary, left);
	if (league) return league;
	const overBudget = sum([feeOf(offer), -left.transfers]);
	if (overBudget > 0) return { ok: false, code: "over-budget", by: overBudget };
	const overCap = sum([salary, -left.wages]);
	if (overCap > 0) return { ok: false, code: "over-wage-cap", by: overCap };
	return null;
}

/** Sends an offer, replacing the player's earlier one. It reserves its cost. */
export function reserveOffer(
	club: ClubFinances,
	offer: MarketOffer,
): LimitResult {
	const refused = refusal(club, offer);
	if (refused) return refused;
	const others = cancelOffer(club, offer.contract.player);
	return { ok: true, club: { ...others, pending: [...others.pending, offer] } };
}

/** Closes a deal for the club that gets or keeps the player. */
export function settleOffer(
	club: ClubFinances,
	offer: MarketOffer,
): LimitResult {
	const refused = refusal(club, offer);
	if (refused) return refused;
	const others = withoutPlayer(club, offer.contract.player);
	return {
		ok: true,
		club: {
			...others,
			contracts: [...others.contracts, offer.contract],
			moves:
				"fee" in offer
					? [...club.moves, { kind: offer.kind, amount: offer.fee }]
					: club.moves,
		},
	};
}

function removePlayer(
	club: ClubFinances,
	player: string,
	move: MoneyMove,
): ClubFinances {
	return { ...withoutPlayer(club, player), moves: [...club.moves, move] };
}

/** The selling side of a transfer or a paid buyout. Both effects are immediate. */
export function sellPlayer(
	club: ClubFinances,
	player: string,
	fee: Money,
): ClubFinances {
	currentContract(club, player);
	return removePlayer(club, player, { kind: "sale", amount: money.parse(fee) });
}

/** Costs this season's wage from the transfer budget (plan 17, D5). */
export function releasePlayer(club: ClubFinances, player: string): LimitResult {
	const { salary } = currentContract(club, player);
	const over = sum([salary, -limitsLeft(club).transfers]);
	if (over > 0) return { ok: false, code: "over-budget", by: over };
	const move = { kind: "release", amount: salary } as const;
	return { ok: true, club: removePlayer(club, player, move) };
}
