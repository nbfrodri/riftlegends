import type {
	CareerFinances,
	MarketOutlook,
	MarketOverview,
	MoneyRange,
	QueryParams,
	StaffPositions,
	StaffPost,
} from "@rift-legends/contracts";
import {
	useCareerSession,
	useSeasonYear,
} from "../../../careers/career-session";
import { useFinances } from "../../../careers/finances";
import { useTeamNames } from "../../../competition/season";
import {
	type PlayerId,
	useMarketOverview,
	useMarketRows,
	useOutlook,
	useStaffTerms,
} from "../../../market/market-data";
import type { ListedTerms, MarketRow, MarketTerms } from "../../../market-rows";
import type { DatabasePlayer } from "../../database-filters";
import type { Member } from "../../staff-table";
import { heldBy, placeFor } from "./posts";

// What the contract in a card reads (plan 17, F1 to F3; #1885), of a player or
// of someone of the staff (plan 29, hiring, U2; #1944).

export type Factor = MarketOutlook["reasons"][number]["factor"];
export type Reason = MarketOutlook["reasons"][number];

/** The user's club, and what it can do in the market. */
export interface Club {
	readonly id: string;
	readonly name: string;
	readonly league: string | undefined;
	readonly outlook: MarketOutlook;
	readonly overview: MarketOverview;
	readonly finances: CareerFinances;
}

/** What the wheel is of, when it is not how he is now (#1620). */
export type Matter =
	| {
			/** An offer: the reasons are of its terms. */
			readonly kind: "offer";
			readonly salary: number;
			readonly years: number;
			/** The one offered to someone of the staff. */
			readonly post?: StaffPost | undefined;
			/** Whether another club makes it for a player of the user's. */
			readonly received: boolean;
	  }
	/** What he asks his club for: he sees it as if he were free to choose. */
	| { readonly kind: "request"; readonly ignoredAmbition: boolean };

type PlayerSubject = MarketRow & {
	readonly kind: "player";
	readonly market: MarketTerms;
};
export type StaffSubject = Member & {
	readonly kind: "staff";
	/** Nobody haggles over them: only their clause is paid. */
	readonly market: ListedTerms & { readonly price: MoneyRange | null };
	/** The post they have in their club, if any. */
	readonly held: StaffPost | undefined;
	/** The one the user's club would give them, or theirs if they are in it. */
	readonly post: StaffPost;
	/** Who has each post in the user's club. */
	readonly positions: StaffPositions | undefined;
	readonly members: readonly Member[];
	/** Leaves the card for the posts of the user's club. */
	readonly toPosts: () => void;
};

export interface ContractFile {
	readonly matter?: Matter;
	readonly person: PlayerSubject | StaffSubject;
	/** Whose they are for the user; without a club, everybody is another's. */
	readonly whose: "own" | "other" | "free";
	/** `null` for a user without one, who only looks (F2). */
	readonly club: Club | null;
	/** The year of the season in play. */
	readonly season: number;
	/** Every player of the career; none in the contract of the staff. */
	readonly rows: readonly MarketRow[];
	readonly teamName: (id: string) => string;
}

export interface ContractRead {
	readonly file: ContractFile | undefined;
	readonly error: Error | null;
}

type Placed = Pick<Member, "team" | "league">;

/** All but who it is of. */
function useClub(
	asked: QueryParams<"market.outlook">,
	everybody: readonly Placed[],
) {
	const session = useCareerSession()?.session ?? 0;
	const season = useSeasonYear() ?? 0;
	const teamName = useTeamNames(session);
	const outlook = useOutlook(asked);
	const overview = useMarketOverview();
	const finances = useFinances(session);
	const error = outlook.error ?? overview.error ?? finances.error ?? null;
	const isRead =
		!error &&
		outlook.data !== undefined &&
		overview.data !== undefined &&
		finances.data !== undefined;
	const team = finances.data?.team;
	const club: Club | null =
		team !== undefined && outlook.data && overview.data && finances.data
			? {
					id: team,
					name: teamName(team),
					league: everybody.find((one) => one.team === team)?.league,
					outlook: outlook.data,
					overview: overview.data,
					finances: finances.data,
				}
			: null;
	return { rest: isRead ? { club, season, teamName } : undefined, error };
}

const whoseIs = (
	{ team, market }: ContractFile["person"],
	club: Club | null,
): ContractFile["whose"] =>
	market.status === "free" ? "free" : team === club?.id ? "own" : "other";

export function usePlayerContract(
	{ id }: DatabasePlayer,
	players: readonly DatabasePlayer[],
): ContractRead {
	const { rows, error } = useMarketRows(players);
	const { rest, ...failed } = useClub({ player: id as PlayerId }, rows);
	const row = rows.find((other) => other.id === id);
	if (error || !rest || !row?.market)
		return { file: undefined, error: error ?? failed.error };
	const person = { ...row, kind: "player" as const, market: row.market };
	return {
		file: { ...rest, person, whose: whoseIs(person, rest.club), rows },
		error: null,
	};
}

export type StaffCrew = Pick<StaffSubject, "members" | "toPosts"> & {
	readonly positions: Readonly<Record<string, StaffPositions>>;
	/** The user's club, if any. */
	readonly mine: string | undefined;
	/** The post they are looked at for; without one, one like theirs. */
	readonly wanted: StaffPost["role"] | undefined;
};

export function useStaffContract(
	member: Member,
	{ positions, mine, wanted, members, toPosts }: StaffCrew,
): ContractRead {
	const { id, team, knownRole } = member;
	const held = team === null ? undefined : heldBy(positions[team], id);
	const own = mine === undefined ? undefined : positions[mine];
	const isOwn = team !== null && team === mine;
	const like = held ?? knownRole;
	const post =
		isOwn && held
			? held
			: placeFor(
					own,
					isOwn || !wanted || wanted === like.role ? like : { role: wanted },
					members,
				);
	const { terms, error } = useStaffTerms();
	const { rest, ...failed } = useClub({ staff: id, post }, members);
	const market = terms.find(({ staff }) => staff === id);
	if (error || !rest || !market)
		return { file: undefined, error: error ?? failed.error };
	const person = {
		...member,
		kind: "staff" as const,
		market: { ...market, price: null },
		held,
		post,
		positions: own,
		members,
		toPosts,
	};
	return {
		file: { ...rest, person, whose: whoseIs(person, rest.club), rows: [] },
		error: null,
	};
}
