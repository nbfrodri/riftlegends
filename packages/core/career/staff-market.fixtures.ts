import {
	careerFacts,
	checkSavedCareer,
	financeFacts,
	marketFacts,
	STAFF_ATTRIBUTES,
	type StaffContract,
	type StaffMember,
	type StaffPost,
	staffContract,
} from "@rift-legends/contracts";
import type { SeasonContent } from "../competition/handlers";
import { careerCore, type Fact, noPackagedContent } from "./career.fixtures";
import { moneyOf } from "./finances.fixtures";
import {
	answersIn,
	careerOf,
	change,
	type MarketGame,
	marketContent,
	marketOf,
	onDay,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { inMarket } from "./market-commands";
import { championRoster, projectFacts } from "./projections";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";
import { staffPerson } from "./staff.fixtures";
import type { offerStaffFrom } from "./staff-market";
import { sackFrom } from "./staff-release";

// Careers whose clubs have staff to hire (plan 29, hiring; #1941): the league
// of four of the market's tests. `kit` and `lou` have no club, and
// `shoal-sub` is a player and staff of Shoal at once.

const person = (
	id: string,
	team: string,
	knownRole: StaffMember["knownRole"],
	level: number,
): StaffMember => ({
	...staffPerson(id, team, knownRole),
	attributes: Object.fromEntries(
		STAFF_ATTRIBUTES.map((key) => [key, level]),
	) as StaffMember["attributes"],
});

const HEAD = { role: "headCoach" } as const;
const ASSISTANT = { role: "assistantCoach" } as const;
const ANALYST = { role: "analyst" } as const;
export const STAFF = [
	person("ana", "forge", HEAD, 72),
	person("bo", "forge", ASSISTANT, 68),
	person("cy", "forge", ANALYST, 66),
	person("flo", "shoal", HEAD, 74),
	person("gus", "shoal", ASSISTANT, 70),
	person("shoal-sub", "shoal", ANALYST, 64),
	person("ivy", "breakwater", HEAD, 73),
	person("jon", "breakwater", HEAD, 65),
	person("kit", "sunspoke", { role: "psychologist" }, 70),
	person("lou", "sunspoke", HEAD, 75),
	person("max", "sunspoke", ASSISTANT, 67),
];

export const PEOPLE = STAFF.map(({ id }) => id as string);
export const CLUBS = ["forge", "shoal", "breakwater", "sunspoke"];

/** The market's facts are ones the catalogues accept. */
export function known(facts: readonly Fact[]) {
	for (const fact of facts) {
		const [schema] = [
			[/^market\.|^contract\.|^player\./, marketFacts.schema] as const,
			[/^finance\./, financeFacts.schema] as const,
			[/^staff\.|^career\./, careerFacts.schema] as const,
		].flatMap(([type, own]) => (type.test(fact.type) ? [own] : []));
		schema?.parse(fact);
	}
}

/** The career and every fact it has told, as its file would keep them. */
export interface StaffGame extends MarketGame {
	readonly told: Fact[];
}

export const staffMarketContent = (): SeasonContent => {
	const content = marketContent()();
	return { ...content, match: { ...content.match, staff: [...STAFF] } };
};

export function staffMarket({
	team = "forge",
	seed = 7,
	answers = false,
}: {
	team?: string;
	seed?: number;
	/** The user answers the players, which the app does not yet (#1886). */
	answers?: boolean;
} = {}): StaffGame {
	const core = careerCore(
		{ fictional: staffMarketContent },
		{ userAnswersPlayers: answers },
	);
	const told: Fact[] = [];
	const game: StaffGame = {
		...core,
		told,
		attempt: (kind, payload) => {
			const answer = core.attempt(kind, payload);
			if (answer.ok) told.push(...(answer.facts as Fact[]));
			return answer;
		},
		send: (kind, payload) => {
			const facts = core.send(kind, payload);
			told.push(...facts);
			return facts;
		},
		move: (...facts) => {
			const { position } = core.session();
			told.push(
				...facts.map((fact, i) => ({ ...fact, position: position + i })),
			);
			return core.move(...facts);
		},
	};
	game.send("career.create", { team, content: "fictional", seed });
	for (const staff of ["kit", "lou"])
		asClub(game, sackFrom, { team: "sunspoke", staff });
	return game;
}

/** Another club of the core offers or sacks, as its AI will (#1765). */
export function asClub(
	game: StaffGame,
	run: typeof offerStaffFrom | typeof sackFrom,
	payload: object,
): Fact[] {
	const session = game.session();
	const done = inMarket(run as typeof sackFrom)(
		session.state,
		payload as Parameters<typeof sackFrom>[1],
	);
	if (!done.ok) throw new Error(JSON.stringify(done.error));
	const facts = done.facts.map((fact, i) => ({
		...fact,
		position: session.position + i,
	}));
	game.told.push(...facts);
	game.restore({
		...session,
		position: session.position + facts.length,
		state: done.state,
	});
	return facts;
}

export const staffIn = (game: MarketGame, id: string) => {
	const view = game.query("content.database", {}).staff as {
		members: { id: string; team: string | null }[];
	};
	return view.members.find((member) => member.id === id)?.team;
};

export const postsIn = (game: MarketGame, team: string) => {
	const view = game.query("content.database", {}).staff as {
		positions: Record<string, Record<string, unknown>>;
	};
	return view.positions[team] ?? {};
};

export const staffContractIn = (game: MarketGame, id: string) =>
	careerOf(game).contracts.find(
		(contract): contract is StaffContract =>
			"staff" in contract && contract.staff === id,
	);

export const signStaff = (
	game: MarketGame,
	id: string,
	terms: Partial<Pick<StaffContract, "salary" | "untilSeason" | "buyout">>,
) =>
	change(game, {
		contracts: careerOf(game).contracts.map((contract) =>
			"staff" in contract && contract.staff === id
				? staffContract(1).parse({ ...contract, ...terms })
				: contract,
		),
	});

export interface StaffTerms {
	readonly staff: string;
	readonly post?: StaffPost;
	readonly salary?: number;
	readonly years?: number;
}

/** Offers little and then what they ask for, and returns the last block. */
export function agree(game: MarketGame, terms: StaffTerms): Fact[] {
	const offer = { salary: 1, years: 2, ...terms };
	const first = game.send("staff.offer", offer);
	const { answer, ask } = answersIn(first).at(-1) ?? {};
	return answer === "counter"
		? game.send("staff.offer", { ...offer, salary: ask })
		: first;
}

/** A day with every window closed, before the season's first series. */
export function closeWindows(game: MarketGame) {
	const [offseason] = seasonWindows(marketOf(game).season);
	if (!offseason) throw new Error("no window");
	onDay(game, offseason.closeDay + 1);
}

/** The head coach of a title `team` would win now, as its facts tell it. */
export function titleCoach(game: StaffGame, team: string) {
	const { moves } = projectFacts(null, game.told as never).rows;
	const honour = {
		team,
		position: Number.MAX_SAFE_INTEGER,
		year: 2026,
		competition: "x",
		mvp: null,
	};
	const start = STAFF.find(
		(member) => member.team === team && member.knownRole.role === "headCoach",
	);
	return championRoster(
		honour,
		{ players: [], coach: start?.id ?? null },
		{ moves, rosters: [] },
	).coach;
}

/** The career as a core that opens its file reads it. */
export function reopened(game: StaffGame) {
	const { state } = game.session();
	const checked = checkSavedCareer(
		parseCareer({ content: careerContent(state), ...saveCareer(state) }),
	);
	if (!checked) throw new Error("not a career this build writes");
	const { moves } = projectFacts(null, game.told as never).rows;
	const years = new Map(
		moves
			.filter(({ kind }) => kind === "staff")
			.map(({ position, year }) => [position, year]),
	);
	const staff = game.told.flatMap((fact) => {
		const year = years.get(fact.position as number);
		return year === undefined ? [] : [{ year, fact }];
	});
	return readCareer(
		noPackagedContent,
		checked,
		game.told,
		moves,
		moneyOf(game.told),
		staff,
	);
}
