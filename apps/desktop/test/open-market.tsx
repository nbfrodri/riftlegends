import {
	type MarketMoves,
	type MarketOpinions,
	type MarketOverview,
	type MarketPlayers,
	type MarketSearches,
	type MarketStaff,
	type MoneyRange,
	type QueryKind,
	type QueryViews,
	STAFF_ATTRIBUTES,
	type StaffRole,
	staffMember,
} from "@rift-legends/contracts";
import { act, screen, within } from "@testing-library/react";
import type { CoreFact } from "../src/shared/bridge";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withFinances } from "./with-finances";
import { withViews } from "./with-views";

// The Market of a fictional career of four clubs, with the real core (#1677).

const careers = careersCore();

const STAFF_NAMES: Record<string, string> = { ana: "Ana", cy: "Cy" };
const person = (id: string, role: Hired["role"], team = "forge") =>
	staffMember.parse({
		id,
		team,
		name: STAFF_NAMES[id] ?? id,
		knownRole: { role },
		attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 60])),
		nationality: "ES",
		languages: ["es"],
	});

export const plain = (text: string | null | undefined) =>
	(text ?? "").replace(/\u00a0|\u202f/g, " ");

type Row = MarketPlayers[number];
type Outlook = NonNullable<QueryViews["market.outlook"]>;
type StaffRow = MarketStaff[number];
/** Someone of the staff the career starts with, besides Ana and Cy. */
export interface Hired {
	id: string;
	team: string;
	role: Exclude<StaffRole, "positionalCoach">;
}
export interface Setup {
	locale?: string;
	overview?: (view: MarketOverview) => MarketOverview | null;
	/** What the market says of some players, by id. */
	players?: Record<string, Partial<Row>>;
	/** Head coaches of the other clubs and what each is worth. */
	coaches?: Record<string, MoneyRange>;
	staff?: readonly Hired[];
	/** The level of some of the staff in some posts, by id; 60 by default. */
	staffLevels?: Record<string, Partial<Record<StaffRole, number>>>;
	/** What the market says of some of the staff, by id. */
	staffTerms?: Record<string, Partial<StaffRow>>;
	/** Ids that the content has without a club. */
	free?: readonly string[];
	/** Ids whose personality nobody published. */
	guessed?: readonly string[];
	/** The level of some players, by id. */
	levels?: Record<string, number>;
	/** The query that the core fails to answer. */
	failing?: QueryKind;
	wagesLeft?: number;
	/** What is left of the league's cap, for a club in a league with one. */
	leagueLeft?: number;
	appraisal?: QueryViews["market.appraisal"];
	/** A test may change this list, and `closed`, and `tell` it. */
	negotiations?: QueryViews["market.negotiations"];
	/** What every player says of the offers for them. */
	received?: MarketOpinions["received"];
	closed?: QueryViews["market.closed"];
	moves?: (view: MarketMoves) => MarketMoves;
	/** What the core says of the searches. */
	searches?: (view: MarketSearches) => MarketSearches;
	/** Changes how a player sees the user's club. */
	outlook?: (view: Outlook) => Outlook | null;
}

export async function openMarket({
	locale = "es-ES",
	overview = (view) => view,
	players = {},
	free = [],
	guessed = [],
	levels = {},
	failing,
	coaches = {},
	staff = [],
	staffLevels = {},
	staffTerms = {},
	wagesLeft,
	leagueLeft,
	appraisal,
	outlook = (view) => view,
	negotiations,
	received,
	closed,
	moves = (view) => view,
	searches = (view) => view,
}: Setup = {}) {
	careers.create({
		name: "Forge",
		staff: [
			person("ana", "headCoach"),
			person("cy", "analyst"),
			...["shoal", "breakwater", "sunspoke"].flatMap((team) =>
				team in coaches ? [person(team, "headCoach", team)] : [],
			),
			...staff.map(({ id, role, team }) => person(id, role, team)),
		],
	});
	const apis = careers.apis();
	if (wagesLeft !== undefined || leagueLeft !== undefined)
		withFinances(apis, (view) => ({
			...view,
			leagueCap:
				leagueLeft === undefined
					? null
					: { value: view.wageCap.value, estimated: true, left: leagueLeft },
			left: { ...view.left, wages: wagesLeft ?? view.left.wages },
		}));
	const listeners = new Set<(facts: readonly CoreFact[]) => void>();
	const { subscribe } = apis.core;
	apis.core.subscribe = (listener) => {
		listeners.add(listener);
		return subscribe(listener);
	};
	withViews(apis, {
		"market.overview": (view) => view && overview(view),
		"market.players": (rows) =>
			rows.map((row) => ({ ...row, ...players[row.player] })),
		"market.staff": (rows) =>
			rows.map((row) => ({
				...row,
				value: coaches[row.staff] ?? row.value,
				...staffTerms[row.staff],
			})),
		"market.appraisal": (view) => appraisal ?? view,
		"market.outlook": (view) => view && outlook(view),
		"market.negotiations": (view) => (negotiations ? [...negotiations] : view),
		"market.opinions": (view) =>
			received ? { received, own: null, request: null } : view,
		"market.closed": (view) => (closed ? [...closed] : view),
		"market.moves": (view) => view && moves(view),
		"market.searches": (view) => view && searches(view),
		"content.database": (view) => ({
			...view,
			// The fictional clubs do not say their league.
			teams: view.teams.map((team) => ({ ...team, league: "LCK" })),
			players: view.players.map((player) => ({
				...player,
				level: levels[player.id] ?? player.level,
				...(free.includes(player.id) && { team: null }),
				...(guessed.includes(player.id) && {
					estimated: ["personality" as const],
				}),
			})),
			...(view.staff && {
				staff: {
					...view.staff,
					members: view.staff.members.map((member) => ({
						...member,
						levels: { ...member.levels, ...staffLevels[member.id] },
						...(free.includes(member.id) && { team: null }),
					})),
				},
			}),
		}),
	});
	const query = apis.core.query.getMockImplementation();
	if (failing && query)
		apis.core.query.mockImplementation(
			async (request) =>
				(request.kind === failing
					? { ok: false, error: { code: "internal-error", params: {} } }
					: await query(request)) as never,
		);
	const opened = await openCareer({ ...careers, apis: () => apis }, locale);
	const es = locale === "es-ES";
	await opened.user.click(
		opened.sidebar.getByRole("button", { name: es ? "Mercado" : "Market" }),
	);
	await screen.findByRole("table");
	/** As if a command of another screen had told it. */
	const tell = (type: string) =>
		act(async () => {
			for (const listener of listeners) listener([{ type, position: 0 }]);
		});
	return { ...opened, tell };
}

export const rowOf = (handle: string) =>
	within(screen.getByRole("table"))
		.getAllByText(handle, { selector: "td *" })[0]
		?.closest("tr") as HTMLTableRowElement;
export const range = (min: number, max: number) => ({ value: { min, max } });
export const until = (untilSeason: number): Partial<Row> => ({
	contract: { salary: 100_000, untilSeason, buyout: null, estimated: [] },
});
