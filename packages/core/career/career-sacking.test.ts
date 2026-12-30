import { careerFacts, checkSavedCareer } from "@rift-legends/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import type { SeasonContent } from "../competition/handlers";
import { packagedDraftContent, packagedMatchContent } from "../content";
import { CONTENT_VERSION } from "../version";
import type { Career, CareerState } from "./career";
import { careerCore, type Fact, playToTheEnd } from "./career.fixtures";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";

// Plan 14 §6.2, D7, D8, D10 and the data of T4: the verdicts move the board's
// trust, a zero sacks the user in the same block as the decisive verdict,
// and a sacked user has no club to play with.

/** Every attribute of `player` at `value`. */
const flat = <P extends { attributes: Record<string, number> }>(
	player: P,
	value: number,
): P => ({
	...player,
	attributes: Object.fromEntries(
		Object.keys(player.attributes).map((key) => [key, value]),
	) as P["attributes"],
});

/**
 * The fictional content with every attribute of Forge's players at `forge`,
 * and of the rest at `rivals` when given. Forge at 0 finishes last and misses
 * the league's only objective, a final; Forge at 100 against
 * rivals at 0 wins the league and meets it. The scenario sets the verdict, not
 * a seed that happened to give it under one version of the simulation.
 */
const forgeAt = (forge: number, rivals?: number) => (): SeasonContent => ({
	content: packagedDraftContent,
	match: {
		...packagedMatchContent,
		players: packagedMatchContent.players.map((player) =>
			player.id.startsWith("forge-")
				? flat(player, forge)
				: rivals === undefined
					? player
					: flat(player, rivals),
		),
	},
	version: CONTENT_VERSION,
});

// The same seed for both: the content, not the seed, decides the verdict.
const created = { team: "forge", content: "fictional", seed: 1 } as const;

type Session = ReturnType<ReturnType<typeof careerCore>["session"]>;

/** The career as it was just before the command that gives its verdict. */
const eveOfVerdict = (content: () => SeasonContent): Session => {
	const game = careerCore({ fictional: content });
	game.send("career.create", created);
	let eve: Session | undefined;
	const send: typeof game.send = (kind, payload) => {
		const before = game.session();
		const facts = game.send(kind, payload);
		if (facts.some(({ type }) => type === "career.objectiveResolved"))
			eve ??= before;
		return facts;
	};
	playToTheEnd({ ...game, send }, created.team, undefined, () => !!eve);
	if (!eve) throw new Error("no verdict");
	return eve;
};

// Each season is played once; the tests start on the eve of its verdict.
let missedEve: Session;
let metEve: Session;
beforeAll(() => {
	missedEve = eveOfVerdict(forgeAt(0));
});
beforeAll(() => {
	metEve = eveOfVerdict(forgeAt(100, 0));
});

const at = (eve: Session) => {
	const game = careerCore();
	game.restore(eve);
	return game;
};
/** A career about to miss the objective, or to meet it. */
const missing = () => at(missedEve);
const meeting = () => at(metEve);

/** A career whose earlier season history is `history`. */
const withHistory = (
	game: ReturnType<typeof careerCore>,
	history: Career["history"],
	extra: Partial<Career> = {},
) => {
	const { state } = game.session();
	const { career } = state;
	if (!career) throw new Error("no career");
	game.restore({
		...game.session(),
		state: { ...state, career: { ...career, history, ...extra } },
	});
};

const earlier = [{ season: 2025, objectives: [{ id: "x", met: false }] }];

const pending = {
	id: "later",
	kind: "placement",
	competition: "rift-league",
	split: "summer",
	target: "final",
} as const;

/** Plays the rest of the season and returns each block of facts. */
const play = (game: ReturnType<typeof careerCore>, team: string) => {
	const blocks: Fact[][] = [];
	playToTheEnd(
		{
			...game,
			send: (kind, payload) => {
				const facts = game.send(kind, payload);
				blocks.push(facts);
				return facts;
			},
		},
		team,
	);
	return blocks;
};

describe("D7 sacked at a split verdict", () => {
	it("checks the first missed split while another objective is still pending", () => {
		const game = missing();
		withHistory(game, earlier, {
			objectives: [...(game.session().state.career?.objectives ?? []), pending],
		});
		const facts = play(game, "forge").flat();
		expect(
			facts.filter(({ type }) => type.startsWith("career.")),
		).toMatchObject([
			{ type: "career.objectiveResolved", met: false },
			{ type: "career.sacked", season: 2026, reason: "repeated" },
			// The club hires a manager of the AI at once (plan 52, H1).
			{ type: "career.vacancyOpened", team: "forge" },
			{ type: "career.waitingStarted", until: 2027 },
			{ type: "career.managerHired", team: "forge" },
		]);
		expect(game.session().state.career?.verdicts).toHaveLength(1);
	});

	it("sacks on a second miss with no bad previous season", () => {
		const game = missing();
		withHistory(game, [{ season: 2025, objectives: [] }], {
			objectives: [
				{ ...pending, id: "winter", split: "winter" },
				...(game.session().state.career?.objectives ?? []),
				pending,
			],
			verdicts: [{ objective: "winter", met: false, placement: 8 }],
		});
		expect(play(game, "forge").flat()).toContainEqual(
			expect.objectContaining({ type: "career.sacked", reason: "grave" }),
		);
	});

	it("emits career.sacked once, after the verdict in the same block", () => {
		const game = missing();
		withHistory(game, earlier);
		const blocks = play(game, "forge");
		const withVerdict = blocks.filter((facts) =>
			facts.some(({ type }) => type === "career.objectiveResolved"),
		);
		expect(withVerdict).toHaveLength(1);
		const types = withVerdict[0]?.map(({ type }) => type) ?? [];
		expect(types.slice(types.indexOf("career.objectiveResolved"))).toEqual([
			"career.objectiveResolved",
			"career.sacked",
			"career.vacancyOpened",
			"career.waitingStarted",
			"career.managerHired",
		]);
		const sacked = blocks.flat().filter(({ type }) => type === "career.sacked");
		expect(sacked).toHaveLength(1);
		expect(sacked[0]).toMatchObject({ season: 2026, reason: "repeated" });
		expect(careerFacts.schema.safeParse(sacked[0]).success).toBe(true);
		expect(game.session().state.career?.sacked).toEqual({
			season: 2026,
			reason: "repeated",
		});
	});

	it("ends the searches of the club that is left (plan 58, E4)", () => {
		const game = missing();
		const order = { person: "scout", day: 350, until: 360 } as never;
		withHistory(game, earlier, {
			searches: { running: [order], lists: [] },
		});
		const facts = play(game, "forge").flat();
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "search.finished",
				person: "scout",
				found: { closed: "changedClub" },
			}),
		);
		expect(game.session().state.career?.searches).toEqual({
			running: [],
			lists: [],
		});
	});

	it("does not sack when the objective is met", () => {
		const game = meeting();
		withHistory(game, earlier);
		const facts = play(game, "forge").flat();
		expect(facts.some(({ type }) => type === "career.sacked")).toBe(false);
	});

	it("does not sack with the option off, whatever the verdicts", () => {
		const game = missing();
		withHistory(game, earlier, { sacking: false });
		const facts = play(game, "forge").flat();
		expect(facts.some(({ type }) => type === "career.objectiveResolved")).toBe(
			true,
		);
		expect(facts.some(({ type }) => type === "career.sacked")).toBe(false);
	});
});

describe("D10 no sacking in the first season", () => {
	it("keeps the user in the first season of the career, trust zero or not", () => {
		const game = missing();
		withHistory(game, [], {
			objectives: [
				{ ...pending, id: "winter", split: "winter" },
				...(game.session().state.career?.objectives ?? []),
			],
			verdicts: [{ objective: "winter", met: false, placement: 8 }],
		});
		const facts = play(game, "forge").flat();
		expect(facts.some(({ type }) => type === "career.objectiveResolved")).toBe(
			true,
		);
		expect(facts.some(({ type }) => type === "career.sacked")).toBe(false);
		expect(game.session().state.career?.sacked).toBeNull();
		// The protection does not soften the verdict.
		expect(game.query("career.overview", {}).board).toMatchObject({ trust: 0 });
	});
});

describe("D8 a sacked user has no club to play with", () => {
	const sackedGame = () => {
		const game = missing();
		withHistory(game, earlier);
		play(game, "forge");
		return game;
	};

	it("cannot play series or advance the season", () => {
		const game = sackedGame();
		for (const [kind, payload] of [
			["season.playDay", { day: 1, maxSeries: 1 }],
			["season.simulateSeries", { series: "any" }],
			["season.playSeries", { series: "any" }],
			["draft.ai", {}],
			["match.play", {}],
		] as const)
			expect(game.attempt(kind, payload)).toMatchObject({
				ok: false,
				error: { code: "wrong-action" },
			});
	});

	it("is still sacked after saving and reading the career back", () => {
		const game = sackedGame();
		const { state } = game.session();
		const content = careerContent(state);
		const checked = checkSavedCareer(
			parseCareer({ content, ...saveCareer(state) }),
		);
		if (!checked) throw new Error("not a career this build writes");
		const setup = { ...state.setup };
		const back: CareerState = readCareer(setup, checked);
		expect(back.career?.sacked).toEqual({ season: 2026, reason: "repeated" });
		expect(back.career?.history).toEqual(earlier);
	});
});

describe("D10 a protected earlier season in the history", () => {
	const protectedEarlier = [
		{
			season: 2025,
			objectives: [{ id: "x", met: false }],
			protected: true,
		},
	];

	it("is saved and read back, and does not count for the trust", () => {
		const game = meeting();
		withHistory(game, protectedEarlier);
		const { state } = game.session();
		const content = careerContent(state);
		const checked = checkSavedCareer(
			parseCareer({ content, ...saveCareer(state) }),
		);
		if (!checked) throw new Error("not a career this build writes");
		const back = readCareer({ ...state.setup }, checked);
		expect(back.career?.history).toEqual(protectedEarlier);
		expect(
			play(game, "forge")
				.flat()
				.some(({ type }) => type === "career.sacked"),
		).toBe(false);
	});
});

describe("T4 the trust meter in the overview", () => {
	it("shows the trust and what moved it", () => {
		const game = missing();
		expect(game.query("career.overview", {}).board).toMatchObject({
			trust: 10000,
			steps: [],
		});
		play(game, "forge");
		const { board } = game.query("career.overview", {}) as {
			board: {
				trust: number;
				steps: { season: number; objectives: unknown[] }[];
			};
		};
		expect(board.trust).toBeGreaterThan(0);
		expect(board.trust).toBeLessThan(10000);
		expect(board.steps).toMatchObject([
			{ season: 2026, objectives: [{ id: "rift-league", met: false }] },
		]);
	});

	it("has no meter with the option off", () => {
		const game = careerCore();
		game.send("career.create", { ...created, sacking: false });
		expect(game.query("career.overview", {}).board).toBeUndefined();
	});
});
