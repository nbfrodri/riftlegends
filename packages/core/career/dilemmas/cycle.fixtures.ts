import {
	careerFacts,
	financeFacts,
	type OpenDilemma,
	playerContract,
} from "@rift-legends/contracts";
import type { SeasonContent } from "../../competition/handlers";
import {
	careerCore,
	type Fact,
	forgeAt,
	noPackagedContent,
	reread,
	sackable,
} from "../career.fixtures";
import { clubObjectives } from "../club-objectives";
import { careerOf, change } from "../prestige.fixtures";
import { staffMarketContent } from "../staff-market.fixtures";
import { dayOf } from "../waiting";
import { calendarDay } from "../weeks";
import { clubNow, nextObjective } from "./club-now";
import { row } from "./dilemmas.fixtures";
import { offerOption } from "./offer";
import type { ClubEvent, ClubNow, Option, Situation, Target } from "./shape";

// Careers that ask their manager for decisions (plan 55; #2087): the league
// has two splits, so the first verdict leaves an objective to play for.

/** A question that `event` brings, of its own family and with three answers. */
export const askedBy = (
	event: ClubEvent["kind"],
	changes: Partial<Situation> = {},
): Situation =>
	row(`on-${event}`, {
		when: { event, all: [] },
		asker: "board",
		family: "board",
		options: [
			{
				id: "spend",
				effects: [
					{ kind: "transfers", share: -200 },
					{ kind: "wageCap", share: 100 },
				],
			},
			{ id: "save", effects: [{ kind: "transfers", share: 200 }] },
			{
				id: "later",
				effects: [{ kind: "transfers", share: 300, season: "next" }],
				later: {
					promise: { kind: "noSignings" },
					broken: [{ kind: "transfers", share: -300, season: "next" }],
				},
			},
		],
		...changes,
	});

/** One for each event, of different families: any of them can follow another. */
export const ROWS: readonly Situation[] = [
	askedBy("objectiveMet"),
	askedBy("objectiveMissed", { family: "staff", asker: "staff" }),
	askedBy("preseason", { family: "manager", asker: "sponsor" }),
];

interface Weeks {
	readonly regular: number;
	/** Without games, between the splits. */
	readonly gap: number;
	readonly playoffs: number;
}

export interface AskedGame extends ReturnType<typeof careerCore> {
	readonly rows: readonly Situation[];
	/** Every fact of the career, with its position. */
	readonly told: Fact[];
}

interface Setup {
	readonly rows?: readonly Situation[];
	readonly seed?: number;
	readonly sacking?: boolean;
}

/** Forge's career with the content `fictional`, asked by `rows`. */
function askingCareer(
	fictional: () => SeasonContent,
	{ rows = ROWS, seed = 7, sacking = true }: Setup,
): AskedGame {
	const core = careerCore({ fictional }, { dilemmas: rows });
	const told: Fact[] = [];
	const keep = (facts: readonly Fact[]) => {
		for (const fact of facts) {
			if (/^(career|dilemma)\./.test(fact.type)) careerFacts.schema.parse(fact);
			if (fact.type.startsWith("finance.")) financeFacts.schema.parse(fact);
			told.push(fact);
		}
	};
	const game: AskedGame = {
		...core,
		rows,
		told,
		attempt: (kind, payload) => {
			const answer = core.attempt(kind, payload);
			if (answer.ok) keep(answer.facts as Fact[]);
			return answer;
		},
		send: (kind, payload) => {
			const facts = core.send(kind, payload);
			keep(facts);
			return facts;
		},
	};
	game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed,
		sacking,
	});
	return game;
}

/** Forge's career, whose level sets if it meets its objectives. */
export function askedCareer({
	level = 100,
	rivals = 100 - level,
	teams,
	weeks,
	...setup
}: Setup & {
	readonly level?: number;
	readonly rivals?: Parameters<typeof forgeAt>[1];
	readonly teams?: number;
	readonly weeks?: Weeks;
} = {}) {
	const game = askingCareer(forgeAt(level, rivals, teams), setup);
	inTwoSplits(game);
	// The windows of the first season are laid out, so these come in the next.
	if (weeks) layOut(game, weeks);
	return game;
}

/**
 * Forge on the eve of 2026, with staff and a substitute to lose, a window open
 * until 4 January and a preseason event about `about`.
 */
export function askedAbout(
	about: readonly string[],
	rows: readonly Situation[] = [askedBy("preseason", { neverRests: true })],
) {
	const game = askingCareer(staffMarketContent, { rows });
	noteEvent(game, about);
	return game;
}

/** Something happens today that the preseason's questions come from. */
export const noteEvent = (game: AskedGame, about: readonly string[] = []) =>
	happens(game, { kind: "preseason", about });

type Happening = ClubEvent extends infer Event
	? Event extends ClubEvent
		? Omit<Event, "day">
		: never
	: never;

/** `happening` is noted today. */
export function happens(game: AskedGame, happening: Happening) {
	const { career, season } = careerOf(game);
	const day = calendarDay(season.year, dayOf(career.season));
	const event = { ...happening, day };
	change(game, {
		dilemmas: {
			...career.dilemmas,
			events: [...career.dilemmas.events, event],
		},
	});
}

/** Forge's board asks for each of `targets` in its split of this season. */
export function askFor(game: AskedGame, ...targets: readonly Target[]) {
	const { career } = careerOf(game);
	change(game, {
		objectives: career.objectives.map((objective, split) => {
			const target = targets[split];
			return objective.kind === "placement" && target
				? { ...objective, target }
				: objective;
		}),
	});
}

/** Asks Forge today for `options`, with the figures of its club. */
export function askNow(
	game: AskedGame,
	options: readonly Option[],
	about: readonly string[] = [],
	odds: ClubNow["odds"] = {},
) {
	const { career, season } = careerOf(game);
	const club = clubNow(career, odds);
	const [row] = game.rows;
	const objective = nextObjective(career)?.id;
	if (!club || !row) throw new Error("nobody to ask");
	const offered = options.map((option) => {
		const figures = offerOption(option, club);
		if (!figures) throw new Error(`${option.id} is not possible`);
		return figures;
	});
	const open = {
		...{ id: `dilemma-${season.year}-${dayOf(career.season)}-forge` },
		...{ situation: row.id, about, text: 0, begun: false, options: offered },
		...(objective !== undefined && { objective }),
	};
	change(game, { dilemmas: { ...career.dilemmas, events: [], open } });
	return open.id;
}

/** Asks for `option` and chooses it. */
export function take(
	game: AskedGame,
	option: Omit<Option, "id">,
	about?: readonly string[],
	odds?: ClubNow["odds"],
) {
	const nothing = { id: "nothing" };
	const id = askNow(game, [{ ...option, id: "yes" }, nothing], about, odds);
	return { id, facts: answer(game, "yes") };
}

export const settledIn = (facts: readonly Fact[]) =>
	facts
		.filter(({ type }) => type === "dilemma.settled")
		.map(({ id, outcome, reason }) => ({
			...{ id, outcome },
			...(reason !== undefined && { reason }),
		}));

function inTwoSplits(game: AskedGame) {
	const { career, season } = careerOf(game);
	const { formats } = sackable(season.formats);
	const split = { ...season, formats };
	change(game, {
		season: { ...career.season, season: split },
		objectives: clubObjectives(split, career)(career.team).objectives,
		contracts: career.contracts.map((contract) =>
			"player" in contract
				? playerContract(1).parse({ ...contract, untilSeason: 2040 })
				: contract,
		),
	});
}

function layOut(game: AskedGame, { regular, gap, playoffs }: Weeks) {
	const { career, season } = careerOf(game);
	const formats = season.formats.map((format) => ({
		...format,
		stages: format.stages.map((stage) => ({
			...stage,
			window:
				stage.id === "regular"
					? { ...stage.window, startWeek: 1, weeks: regular }
					: {
							...stage.window,
							startWeek: 1 + regular + gap,
							weeks: playoffs,
						},
		})),
	}));
	change(game, {
		season: { ...career.season, season: { ...season, formats } },
	});
}

export const dilemmaOf = (game: Pick<AskedGame, "query">) =>
	game.query("career.dilemma", {}) as unknown as OpenDilemma | null;

export function openOf(game: Pick<AskedGame, "query">): OpenDilemma {
	const open = dilemmaOf(game);
	if (!open) throw new Error("nothing is asked");
	return open;
}

/** The next command of a user who only goes on, series by series. */
export function step(game: AskedGame, maxSeries = 100): Fact[] {
	const pending = game.season()?.season?.pending;
	if (pending) return game.send("season.simulateSeries", { series: pending });
	const { day } = game.query("season.overview", {});
	return day === null
		? game.send("career.nextSeason", {})
		: game.send("season.playDay", { day, maxSeries });
}

/** Goes on until `is` accepts what a command tells, which it returns. */
export function stepUntil(
	game: AskedGame,
	is: (facts: readonly Fact[]) => boolean,
	maxSeries?: number,
): Fact[] {
	for (let commands = 0; commands < 1000; commands++) {
		const facts = step(game, maxSeries);
		if (is(facts)) return facts;
	}
	throw new Error("it never happens");
}

export const tells =
	(type: string) =>
	(facts: readonly Fact[]): boolean =>
		facts.some((fact) => fact.type === type);
export const untilAsked = (game: AskedGame, maxSeries?: number) =>
	stepUntil(game, tells("dilemma.opened"), maxSeries);

export const answer = (game: AskedGame, option: string | null) =>
	game.send("dilemma.answer", { id: openOf(game).id, option });

export const typesOf = (facts: readonly Fact[]) =>
	facts.map(({ type }) => type);

/** The career as its file gives it back, with the facts it keeps. */
export function reopen(game: AskedGame) {
	const starts = game.told.flatMap(({ type }, n) =>
		type === "season.created" ? [n] : [],
	);
	const { state } = game.session();
	const facts = game.told.slice(starts.at(-2) ?? starts[0]);
	return reread(state, facts, { ...noPackagedContent, dilemmas: game.rows });
}
