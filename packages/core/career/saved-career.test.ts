import {
	checkSavedCareer,
	competitionCommands,
	competitionQueries,
	staffId,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import playerStats from "../content/real/player-stats.json";
import { openSession } from "../server/dispatcher";
import { careerStateWith } from "./career";
import {
	careerCore,
	draftTurn,
	noPackagedContent,
	reread,
} from "./career.fixtures";
import { careerDispatcher } from "./handlers";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";

// Plan 13, P5 and P6 (#729): a career saves its state, its series rows and its
// content copy, and reads them back with its own copy, whatever content the
// app packages by then.

const forge = { team: "forge", content: "fictional", seed: 3 } as const;

/** A career with a day played in a batch and the user's series half drafted. */
/**
 * A career in the middle of the user's series, after `simulated` earlier ones
 * of the user played by the coaches.
 */
function midSeries(simulated = 0) {
	const game = careerCore();
	game.send("career.create", forge);
	let skip = simulated;
	for (let guard = 0; guard < 50; guard++) {
		const pending = game.season()?.season?.pending;
		if (pending && skip > 0) {
			game.send("season.simulateSeries", { series: pending });
			skip--;
			continue;
		}
		if (pending) {
			game.send("season.playSeries", { series: pending });
			for (let turn = 0; turn < 5; turn++) draftTurn(game, forge.team);
			return game;
		}
		const { day } = game.query("season.overview", {}) as { day: number };
		game.send("season.playDay", { day, maxSeries: 1 });
	}
	throw new Error("the user never played");
}

describe("last season in the career copy (plan 42, C3 and H3)", () => {
	it("accepts a missing season and rejects more wins than games in a save", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const state = game.session().state;
		expect(reread(state).career?.content.previousSeason).toBeUndefined();
		const [row] = playerStats.players;
		if (!row) throw new Error("Expected a player with games");
		const checkWins = (wins: number) => {
			const content = JSON.stringify({
				...state.career?.content,
				previousSeason: {
					year: playerStats.provenance.season,
					players: [{ ...row, wins }],
					teams: [],
				},
			});
			return checkSavedCareer(parseCareer({ content, ...saveCareer(state) }));
		};
		expect(checkWins(row.games)).toBeDefined();
		expect(checkWins(row.games + 1)).toBeUndefined();
	});
});

describe("real honours in the career copy (plan 27, R1 and R3)", () => {
	const honours = {
		competitions: [
			{
				year: 2025,
				event: "msi",
				name: "MSI 2025",
				champion: { name: "A", id: "A" },
			},
		],
		players: [
			{
				player: "forge-mid",
				titles: [0],
				lostFinals: [],
				awards: [],
				starterYears: [2025],
			},
		],
	};
	const checked = (copy: object) => {
		const game = careerCore();
		game.send("career.create", forge);
		const { state } = game.session();
		const content = JSON.stringify({ ...state.career?.content, ...copy });
		return checkSavedCareer(parseCareer({ content, ...saveCareer(state) }));
	};

	it("accepts a career saved before them, and keeps the ones it has", () => {
		expect(checked({})?.content.honours).toBeUndefined();
		expect(checked({ honours })?.content.honours).toEqual(honours);
	});

	it("rejects an honour of a competition that is not in the list", () => {
		const [player] = honours.players;
		for (const wrong of [{ titles: [1] }, { titles: [], lostFinals: [0] }])
			expect(
				checked({
					honours: { ...honours, players: [{ ...player, ...wrong }] },
				}),
			).toBeUndefined();
	});
});

describe("a saved career (P5, P6)", () => {
	it("fills in only missing personalities in an older content copy (plan 17 C2)", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const state = game.session().state;
		const copy = JSON.parse(careerContent(state));
		delete copy.content.players[0].personality;
		copy.content.players[1].personality = "loyal";
		const checked = checkSavedCareer(
			parseCareer({ content: JSON.stringify(copy), ...saveCareer(state) }),
		);
		expect(checked?.content.content.players.slice(0, 2)).toMatchObject([
			{ personality: "balanced" },
			{ personality: "loyal" },
		]);
	});

	it("reads back the state it saved, with its own content copy", () => {
		const game = midSeries();
		const state = game.session().state;
		expect(state.career?.season.human).toBeDefined();

		const read = reread(state);
		expect(saveCareer(read)).toEqual(saveCareer(state));
		expect(careerContent(read)).toBe(careerContent(state));
		expect(read.career?.id).toBe("career-1");
		expect(read.setup).toBe(noPackagedContent);
	});

	it("keeps the sacking option and whether it was chosen (D1, I6)", () => {
		const game = careerCore();
		game.send("career.create", { ...forge, sacking: false });
		const state = game.session().state;
		const read = reread(state);
		expect(read.career).toMatchObject({ sacking: false, sackingChosen: true });
		const { career } = state;
		if (!career) throw new Error("no career");
		const legacy = { ...state, career: { ...career, sackingChosen: false } };
		expect(reread(legacy).career).toMatchObject({
			sacking: false,
			sackingChosen: false,
		});
	});

	it("is not a career of this build without the option", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const saved = saveCareer(game.session().state);
		const { sacking: _, ...old } = JSON.parse(saved.state);
		const parsed = parseCareer({
			content: careerContent(game.session().state),
			state: JSON.stringify(old),
			series: saved.series,
		});
		expect(checkSavedCareer(parsed)).toBeUndefined();
	});

	it("keeps the staff positions the manager set, none at first (#1438)", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const state = game.session().state;
		const { career } = state;
		if (!career) throw new Error("no career");
		expect(career.staffPositions).toEqual({});
		const positions = {
			forge: {
				headCoach: staffId.parse("a"),
				analysts: [staffId.parse("b")],
				positionalCoaches: { mid: staffId.parse("c") },
			},
		};
		const set = { ...state, career: { ...career, staffPositions: positions } };
		expect(reread(set).career?.staffPositions).toEqual(positions);
	});

	it("is not a career of this build without staff positions, or with someone in two", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const saved = saveCareer(game.session().state);
		const content = careerContent(game.session().state);
		const { staffPositions: _, ...old } = JSON.parse(saved.state);
		const check = (state: object) =>
			checkSavedCareer(
				parseCareer({
					content,
					state: JSON.stringify(state),
					series: saved.series,
				}),
			);
		expect(check(old)).toBeUndefined();
		const twice = { headCoach: "a", analysts: ["a"], positionalCoaches: {} };
		expect(check({ ...old, staffPositions: { forge: twice } })).toBeUndefined();
	});

	it("keeps its AI managers (plan 52, #1758)", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const state = game.session().state;
		const managers = state.career?.managers ?? [];
		expect(managers.length).toBeGreaterThan(0);
		expect(reread(state).career?.managers).toEqual(managers);
	});

	it("allows several unemployed managers but only one per club", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const { state } = game.session();
		const { career } = state;
		if (!career) throw new Error("no career");
		const check = (team: string | null) => {
			const managers = career.managers.map((manager, i) =>
				i < 2 ? { ...manager, team } : manager,
			);
			const saved = saveCareer({ ...state, career: { ...career, managers } });
			return checkSavedCareer(
				parseCareer({ content: careerContent(state), ...saved }),
			);
		};
		expect(check(null)).toBeDefined();
		expect(check("shoal")).toBeUndefined();
	});

	it("is not a career of this build with an offer of a team it does not have", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const { state } = game.session();
		const { career } = state;
		if (!career) throw new Error("no career");
		const check = (team: string) => {
			const offers = [
				{ offerId: "o", team, expires: 9, kind: "vacancy" as const },
			];
			const saved = saveCareer({ ...state, career: { ...career, offers } });
			return checkSavedCareer(
				parseCareer({ content: careerContent(state), ...saved }),
			);
		};
		expect(check("shoal")).toBeDefined();
		expect(check("nowhere")).toBeUndefined();
	});

	it("is not a career of this build with two managers of one id, idle or not", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const { state } = game.session();
		const { career } = state;
		const [first] = career?.managers ?? [];
		if (!career || !first) throw new Error("no manager");
		const check = (id: string, idle: boolean) => {
			const managers = [
				...career.managers.map((manager) =>
					idle && manager === first ? { ...manager, team: null } : manager,
				),
				{ ...first, id, team: null },
			];
			const saved = saveCareer({ ...state, career: { ...career, managers } });
			return checkSavedCareer(
				parseCareer({ content: careerContent(state), ...saved }),
			);
		};
		expect(check("manager-42", true)).toBeDefined();
		expect(check(first.id, true)).toBeUndefined();
		expect(check(first.id, false)).toBeUndefined();
	});

	it("saved before the AI managers, opens with the ones of its seed (#1758)", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const state = game.session().state;
		const saved = saveCareer(state);
		const { managers: _, ...old } = JSON.parse(saved.state);
		const checked = checkSavedCareer(
			parseCareer({
				content: careerContent(state),
				state: JSON.stringify(old),
				series: saved.series,
			}),
		);
		if (!checked) throw new Error("A career saved before the managers opens");
		const read = readCareer(noPackagedContent, checked, undefined);
		expect(read.career?.managers).toEqual(state.career?.managers);
	});

	it("is not a career of this build with a manager of no known profile", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const saved = saveCareer(game.session().state);
		const state = JSON.parse(saved.state);
		const [first, ...rest] = state.managers;
		const odd = {
			...state,
			managers: [{ ...first, profile: "lucky" }, ...rest],
		};
		const parsed = parseCareer({
			content: careerContent(game.session().state),
			state: JSON.stringify(odd),
			series: saved.series,
		});
		expect(checkSavedCareer(parsed)).toBeUndefined();
	});

	it("goes on as if it had never been saved", () => {
		const game = midSeries();
		const session = game.session();
		const read = openSession(session.id, reread(session.state));
		const reopened = { ...session, state: read.state };

		let a = session;
		let b = reopened;
		for (let turn = 0; turn < 20; turn++) {
			const send = (kind: string, payload: object) => {
				const command = {
					v: 1,
					sessionId: a.id,
					kind,
					expectedPosition: a.position,
					payload,
				} as Parameters<typeof careerDispatcher.handle>[1];
				const left = careerDispatcher.handle(a, command);
				const right = careerDispatcher.handle(b, command);
				expect(right.response).toEqual(left.response);
				if (!left.response.ok) throw new Error("rejected");
				a = left.session;
				b = right.session;
				return left.response.facts as never;
			};
			const query = (kind: string, params: object) => {
				const view = careerDispatcher.query(a, {
					v: 1,
					sessionId: a.id,
					kind,
					params,
				} as Parameters<typeof careerDispatcher.query>[1]);
				if (!view.ok) throw new Error(kind);
				return view.view as Record<string, unknown>;
			};
			if (a.state.career?.season.human?.state.phase === "over") break;
			draftTurn({ send, query }, forge.team);
		}
		expect(saveCareer(b.state)).toEqual(saveCareer(a.state));
	});

	it("writes every series row once, then only the new ones", () => {
		// The user's first series opens the season: one before it is played.
		const game = midSeries(1);
		const state = game.session().state;
		const records = state.career?.season.season?.records;
		expect(records?.size).toBeGreaterThan(0);
		expect(saveCareer(state).series.map(({ id }) => id)).toEqual([
			...(records?.keys() ?? []),
		]);
		expect(saveCareer(state, state).series).toEqual([]);
	});

	it("needs a career to save", () => {
		expect(() => saveCareer(careerStateWith(noPackagedContent))).toThrow(
			/career/,
		);
	});
});

describe("the ids a saved career keeps (#1359)", () => {
	const game = midSeries(1);
	const state = game.session().state;
	const parsed = parseCareer({
		content: careerContent(state),
		...saveCareer(state),
	});
	const [played] = parsed.records.values();

	/** Whether the career still opens with one more record of these ids. */
	const opensWith = (series: string, stage: string) =>
		checkSavedCareer({
			...parsed,
			records: new Map([
				...parsed.records,
				[series, { ...(played as object), id: series, stage }],
			]),
		}) !== undefined;

	// Short ids, the strings around each limit, and any other string.
	const anyId = fc.oneof(
		fc.string({ minLength: 1, maxLength: 8 }),
		fc.integer({ min: 1, max: 300 }).map((length) => "s".repeat(length)),
		fc.string({ maxLength: 300 }),
	);

	it("can ask for every series it opens with", async () => {
		await fc.assert(
			fc.property(anyId, (series) => {
				fc.pre(opensWith(series, "regular"));
				const { kinds: commands } = competitionCommands;
				const { kinds: queries } = competitionQueries;
				const asked = [
					commands["season.playSeries"].safeParse({ series }),
					commands["season.simulateSeries"].safeParse({ series }),
					queries["competition.pickRecords"].safeParse({ series }),
					queries["season.seriesSummary"].safeParse({ series }),
					queries["season.matchView"].safeParse({ series, game: 0 }),
				];
				expect(asked.map(({ success }) => success)).not.toContain(false);
			}),
			{ numRuns: 50 },
		);
	});

	it("can ask for every stage it opens with", async () => {
		await fc.assert(
			fc.property(anyId, (stage) => {
				fc.pre(opensWith("extra", stage));
				const { kinds: queries } = competitionQueries;
				const asked = [
					"competition.standings",
					"competition.destinations",
					"competition.bracket",
					"competition.draw",
				] as const;
				for (const kind of asked) {
					const params = { competition: "rift-league", stage };
					expect(queries[kind].safeParse(params).success).toBe(true);
				}
			}),
			{ numRuns: 50 },
		);
	});
});

describe("the closed seasons of a saved career (#1429, #1835)", () => {
	const state = midSeries(1).session().state;
	const year = state.career?.season.season?.year ?? 0;
	const parsed = parseCareer({
		content: careerContent(state),
		...saveCareer(state),
	});
	const [played] = parsed.records;
	if (!played) throw new Error("no series played");
	const [id, record] = played;

	/** Whether it opens with a row of each closed year, `ago` seasons back. */
	const opens = (first: number | undefined, ...ago: number[]) =>
		checkSavedCareer({
			...parsed,
			firstSeason: first === undefined ? first : year - first,
			records: new Map([
				...parsed.records,
				...ago.map((n) => [`${year - n}:${id}`, record] as const),
			]),
		}) !== undefined;

	it("opens with the rows of every season since its first", () => {
		expect(opens(0)).toBe(true);
		expect(opens(1, 1)).toBe(true);
		expect(opens(3, 3, 2, 1)).toBe(true);
	});

	it("does not open without the rows of one, whichever it is", () => {
		expect(opens(3, 2, 1)).toBe(false);
		expect(opens(3, 3, 1)).toBe(false);
		expect(opens(3, 3, 2)).toBe(false);
		expect(opens(3)).toBe(false);
	});

	it("does not open with rows from before its first season or after", () => {
		expect(opens(0, 1)).toBe(false);
		expect(opens(1, 1, 0)).toBe(false);
		expect(opens(1, -1)).toBe(false);
	});

	it("still finds a gap when no facts tell its first season", () => {
		expect(opens(undefined)).toBe(true);
		expect(opens(undefined, 2, 1)).toBe(true);
		expect(opens(undefined, 2)).toBe(false);
		expect(opens(undefined, 0)).toBe(false);
	});

	it("takes the seasons already checked without their rows", () => {
		const reopened = (first: number, ...ago: number[]) =>
			checkSavedCareer(
				parseCareer({
					content: careerContent(state),
					state: saveCareer(state).state,
					series: [...saveCareer(state).series],
					firstSeason: year - first,
					checkedSeasons: new Set(ago.map((n) => year - n)),
				}),
			);
		expect(reopened(2, 2, 1)?.records).toEqual(parsed.records);
		// They still count as seasons: one of them lost is a damaged career.
		expect(reopened(2, 1)).toBeUndefined();
		expect(reopened(1, 1, 0)).toBeUndefined();
	});
});
