import {
	type LeagueRules,
	type Money,
	money,
	type PlayerContract,
	type StaffContract,
} from "@rift-legends/contracts";
import { assertSafeInteger, max } from "../math/int";

/** Money already moved this season. Only a sale brings money in. */
export interface MoneyMove {
	readonly kind: "transfer" | "buyout" | "sale" | "release";
	readonly amount: Money;
}

type Contract = PlayerContract | StaffContract;

/**
 * `contract` is what the club offers. A free agent and a renewal cost no fee.
 * Another club only gets staff under contract by paying the buyout (P10).
 */
export type MarketOffer =
	| {
			readonly kind: "transfer";
			readonly contract: PlayerContract;
			readonly fee: Money;
	  }
	| {
			readonly kind: "buyout";
			readonly contract: Contract;
			readonly fee: Money;
	  }
	| { readonly kind: "sign" | "renew"; readonly contract: Contract };

/** Whose contract it is. A contract or an offer's contract names him too. */
type Person =
	| (Pick<PlayerContract, "player"> & { readonly staff?: never })
	| (Pick<StaffContract, "staff"> & { readonly player?: never });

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
	/** Unanswered offers, at most one per person. They reserve money (D3). */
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

/** What is left of a transfer budget after what has moved. */
export function transfersLeft({
	transferBudget,
	moves,
}: Pick<ClubFinances, "transferBudget" | "moves">) {
	return sum([
		transferBudget,
		...moves.map(({ kind, amount }) => (kind === "sale" ? amount : -amount)),
	]);
}

function feeOf(offer: MarketOffer) {
	return "fee" in offer ? money.parse(offer.fee) : 0;
}

const idOf = (person: Person): string => person.player ?? person.staff;

/** One id is one person, who plays or is staff but never both. */
const belongsTo = (person: Person) => (contract: Contract) =>
	idOf(contract) === idOf(person);

const sameRole = (one: Person, other: Person) =>
	(one.player === undefined) === (other.player === undefined);

export const inForce = <C extends Contract>(
	contracts: readonly C[],
	season: number,
) => contracts.filter((contract) => contract.untilSeason >= season);

/** What `contracts` cost in `season`: finished ones no longer count (H2). */
export const wagesOf = (contracts: readonly Contract[], season: number) =>
	sum(inForce(contracts, season).map(({ salary }) => salary));

const contractOf = (club: ClubFinances, person: Person) =>
	inForce(club.contracts, club.season).find(belongsTo(person));

function currentContract(club: ClubFinances, person: Person) {
	const contract = contractOf(club, person);
	if (!contract || !sameRole(contract, person))
		throw new RangeError(`${idOf(person)} has no such contract here`);
	return contract;
}

/** Ends an offer without a deal: declined, withdrawn or lapsed. */
export function cancelOffer(club: ClubFinances, person: Person): ClubFinances {
	const isHis = belongsTo(person);
	return {
		...club,
		pending: club.pending.filter((offer) => !isHis(offer.contract)),
	};
}

function withoutPerson(club: ClubFinances, person: Person): ClubFinances {
	const isHis = belongsTo(person);
	return {
		...cancelOffer(club, person),
		contracts: club.contracts.filter((contract) => !isHis(contract)),
	};
}

/**
 * What the club can still commit. Wages go negative if the cap fell (P6).
 * `leagueWages` is undefined in a league without a cap.
 */
export function limitsLeft(club: ClubFinances) {
	const { rules, pending } = club;
	const current = inForce(club.contracts, club.season);
	const newcomers = pending.filter(
		({ contract }) => "player" in contract && !contractOf(club, contract),
	);
	// Until he answers a renewal, he may stay on his current wage.
	const reservedWages = pending.map(({ contract }) =>
		max(0, contract.salary - (contractOf(club, contract)?.salary ?? 0)),
	);
	const wages = sum([wagesOf(current, club.season), ...reservedWages]);
	const academyWages = wagesOf(club.academy, club.season);
	const players = current.filter((c) => "player" in c).length;
	return {
		transfers: sum([
			transfersLeft(club),
			...pending.map((offer) => -feeOf(offer)),
		]),
		wages: sum([club.wageCap, -wages, -academyWages]),
		leagueWages:
			rules.salaryCap === undefined ? undefined : rules.salaryCap - wages,
		rosterSpots: rules.maxRosterSize - players - newcomers.length,
	};
}

interface Cap {
	readonly cap: number;
	readonly left: number;
}

/**
 * Both caps are hard, so the one that leaves less is the one that counts (P2).
 * It is not always the lower: the academy only counts for the board's.
 */
export const countingCap = (board: Cap, league: Cap | null) =>
	league && league.left < board.left
		? ({ by: "league", ...league } as const)
		: ({ by: "board", ...board } as const);

/**
 * What the club would have left with `offer` signed, whatever his earlier
 * offer reserved: below zero, the offer breaks that limit.
 */
export function limitsAfter(
	club: ClubFinances,
	offer: MarketOffer,
): ReturnType<typeof limitsLeft> {
	const { contract } = offer;
	const salary = money.parse(contract.salary);
	// As if he were not here: his new terms replace the old ones.
	const left = limitsLeft(withoutPerson(club, contract));
	return {
		transfers: sum([left.transfers, -feeOf(offer)]),
		wages: sum([left.wages, -salary]),
		leagueWages:
			left.leagueWages === undefined
				? undefined
				: sum([left.leagueWages, -salary]),
		rosterSpots: left.rosterSpots - ("player" in contract ? 1 : 0),
	};
}

function leagueRefusal(
	rules: ClubFinances["rules"],
	contract: Contract,
	after: ReturnType<typeof limitsLeft>,
): LimitRefusal | null {
	const isPlayer = "player" in contract;
	const excesses = [
		["minimumSalary", isPlayer ? rules.minimumSalary - contract.salary : 0],
		["salaryCap", -(after.leagueWages ?? 0)],
		["maxRosterSize", isPlayer ? -after.rosterSpots : 0],
	] as const;
	const broken = excesses.find(([, by]) => by > 0);
	if (!broken) return null;
	const [rule, by] = broken;
	return { ok: false, code: "league-rule", rule, by };
}

/** Changing role under contract, from staff to player or back, is #1804's job. */
function assertPossible(club: ClubFinances, { kind, contract }: MarketOffer) {
	if (contract.untilSeason < club.season)
		throw new RangeError("Cannot offer an expired contract");
	const current = contractOf(club, contract);
	const renewable = current !== undefined && sameRole(current, contract);
	const inAcademy = inForce(club.academy, club.season).some(
		belongsTo(contract),
	);
	if (inAcademy || (kind === "renew" ? !renewable : current))
		throw new RangeError(`Cannot ${kind} ${idOf(contract)}`);
}

/** Null when the offer fits, whatever his earlier offer reserved. */
function refusal(club: ClubFinances, offer: MarketOffer): LimitRefusal | null {
	assertPossible(club, offer);
	const after = limitsAfter(club, offer);
	const league = leagueRefusal(club.rules, offer.contract, after);
	if (league) return league;
	const { transfers, wages } = after;
	if (transfers < 0) return { ok: false, code: "over-budget", by: -transfers };
	if (wages < 0) return { ok: false, code: "over-wage-cap", by: -wages };
	return null;
}

/** Sends an offer, replacing his earlier one. It reserves its cost. */
export function reserveOffer(
	club: ClubFinances,
	offer: MarketOffer,
): LimitResult {
	const refused = refusal(club, offer);
	if (refused) return refused;
	const others = cancelOffer(club, offer.contract);
	return { ok: true, club: { ...others, pending: [...others.pending, offer] } };
}

/** Closes a deal for the club that gets or keeps him. */
export function settleOffer(
	club: ClubFinances,
	offer: MarketOffer,
): LimitResult {
	const refused = refusal(club, offer);
	if (refused) return refused;
	const others = withoutPerson(club, offer.contract);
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

/** The selling side of a transfer or a paid buyout. Both effects are immediate. */
export function sellContract(
	club: ClubFinances,
	person: Person,
	fee: Money,
): ClubFinances {
	currentContract(club, person);
	const move = { kind: "sale", amount: money.parse(fee) } as const;
	return { ...withoutPerson(club, person), moves: [...club.moves, move] };
}

/** Costs this season's wage from the transfer budget (plan 17, D5). */
export function releaseContract(
	club: ClubFinances,
	person: Person,
): LimitResult {
	const { salary } = currentContract(club, person);
	const over = sum([salary, -limitsLeft(club).transfers]);
	if (over > 0) return { ok: false, code: "over-budget", by: over };
	const move = { kind: "release", amount: salary } as const;
	return {
		ok: true,
		club: { ...withoutPerson(club, person), moves: [...club.moves, move] },
	};
}
