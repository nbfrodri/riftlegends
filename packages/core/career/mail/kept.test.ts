import {
	isNewMail,
	type KeptMessage,
	MAIL_PAGE,
	MAIL_PAGE_FACTS,
	type PlayerContract,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import type { Career } from "../career";
import type { Fact } from "../career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	enrich,
	negotiationOf,
	offerBy,
	onDay,
	sign,
} from "../market.fixtures";
import { busyMarket, marketSteps, takeStep } from "../market-steps.fixtures";
import { offerStaffFrom } from "../staff-market";
import {
	asClub,
	type StaffGame,
	staffContractIn,
	staffMarket,
} from "../staff-market.fixtures";
import { foldMail } from "./fold";
import { keptMail } from "./kept";
import {
	benchOffer,
	keptOf,
	madeRequest,
	mailFileOf,
	mailOf,
} from "./mail.fixtures";
import { byNewestMail, type MailContext, type MailRow } from "./threads";

// Plan 56, G1, G3 to G6 and N4 (#2122): what the mail keeps to read.

type Told = Record<string, unknown> & { type: string };
const id = (player: string) => player as PlayerContract["player"];

const kept = (game: StaffGame) => keptOf(game, game.told);
const kinds = (game: StaffGame) => kept(game).messages.map(({ kind }) => kind);

const feeBelowClause = (game: StaffGame) =>
	(contractIn(game, "forge-sub")?.buyout ?? 0) - 1;

/** The fact that starts another season, as the career's own but for its year. */
const nextSeason = (game: StaffGame, year: number, humanTeam = "forge") => ({
	...game.told.find(({ type }) => type === "season.created"),
	type: "season.created",
	year,
	humanTeam,
});

/** An offer of Shoal's for one of the user's. */
function wanted(game: StaffGame, terms: object = {}) {
	enrich(game, "shoal");
	const facts = offerBy(game, {
		from: "shoal",
		player: id("forge-sub"),
		// Anything more would pay his clause, and nobody would ask the user.
		fee: feeBelowClause(game),
		salary: 900_000,
		years: 2,
		...terms,
	});
	game.told.push(...facts);
	return negotiationOf(game, "forge-sub", "shoal")?.offerId;
}

/** Tells `facts` that no command of the test gives. */
function tell(game: StaffGame, ...facts: Told[]) {
	const session = game.session();
	const { position } = session;
	game.told.push(
		...facts.map((fact, i) => ({ ...fact, position: position + i })),
	);
	game.restore({ ...session, position: position + facts.length });
}

const asked = (player: string, kind = "renew", until = 27) => ({
	type: "player.requested",
	player,
	kind,
	until,
	components: [],
});
const resolved = (player: string, answer: string, kind = "renew") => ({
	type: "player.requestResolved",
	player,
	kind,
	answer,
});

const received = (team: string) => ({
	type: "career.offerReceived",
	...benchOffer(team, 40),
});

describe("open and over are every matter (G1)", () => {
	let game: StaffGame;
	let opened: ReturnType<StaffGame["session"]>;
	let start: number;
	const seen = new Set<string>();
	beforeAll(() => {
		game = busyMarket();
		opened = game.session();
		start = game.told.length;
	});

	/** The offers for the user's and the requests of theirs, by the facts. */
	const mattersTold = () =>
		new Set(
			game.told.flatMap((fact) => {
				if (fact.type === "player.requested")
					return [`${fact.kind} ${fact.player}`];
				return fact.type === "market.offerMade" &&
					fact.to === "forge" &&
					fact.from !== "forge" &&
					fact.player
					? [`${fact.from} ${fact.player}`]
					: [];
			}),
		);
	const mattersWaiting = () =>
		mailOf(game).flatMap((message) => {
			if (message.kind === "requests")
				return message.players.map((player) => `${message.asks} ${player}`);
			return message.kind === "offers"
				? message.offers.map((offer) => {
						const { from, player } = careerOf(game).market.negotiations.find(
							({ offerId }) => offerId === offer,
						) as { from: string; player: string };
						return `${from} ${player}`;
					})
				: [];
		});
	const mattersKept = (messages: readonly KeptMessage[]) =>
		messages.flatMap((message) => {
			if (message.kind === "requests")
				return message.players.map(({ player }) => `${message.asks} ${player}`);
			return message.kind === "offers"
				? message.offers.map(({ club }) => `${club} ${message.player}`)
				: [];
		});

	it.each(Array.from({ length: 10 }, (_, index) => index + 1))(
		"whatever the market does (%i)",
		async (seed) => {
			await fc.assert(
				fc.property(marketSteps, (all) => {
					game.restore(opened);
					game.told.length = start;
					for (const next of all) takeStep(game, next);
					const { messages, waiting } = kept(game);
					const open = mailOf(game);
					// Each message that waits is one the mail follows.
					expect(Object.keys(waiting).sort()).toEqual(
						open.map((message) => message.id).sort(),
					);
					for (const message of messages) {
						seen.add(message.kind);
						// A message is over only when nothing in it waits.
						const [key] = message.id.split("@");
						const talk = message.kind === "talks";
						if (talk) expect(open.map((own) => own.id)).not.toContain(key);
					}
					const matters = new Set([
						...mattersWaiting(),
						...mattersKept(messages),
					]);
					// Those over in a message that still waits come with it.
					const { context } = mailThreads(game);
					for (const matter of context) matters.add(matter);
					expect(matters).toEqual(mattersTold());
				}),
				{ numRuns: 10, seed },
			);
		},
	);

	/** What is over in a message with something else to answer. */
	const mailThreads = (own: StaffGame) => ({
		context: mailFileOf(own.told)
			.file.mailThreads()
			.filter(({ matters }) => matters.some(({ turn }) => turn === "user"))
			.flatMap(({ kind, key, matters }) =>
				matters.flatMap(({ of, facts, turn }) => {
					if (turn !== "over") return [];
					if (kind === "requests") return [`${key.split("-")[1]} ${of}`];
					const made = own.told.find(({ position }) => position === facts[0]);
					return kind === "offers" ? [`${made?.from} ${made?.player}`] : [];
				}),
			),
	});

	it("goes through every kind the market has", () => {
		expect([...seen]).toEqual(
			expect.arrayContaining(["offers", "talks", "requests", "poached"]),
		);
	});
});

describe("how each matter ended (G1)", () => {
	it("tells an offer refused, sold or that he did not want", () => {
		const game = staffMarket();
		const offerId = wanted(game);
		expect(kept(game).messages).toEqual([]);
		game.send("market.answer", { offerId, answer: "reject" });
		expect(kept(game).messages).toMatchObject([
			{
				kind: "offers",
				team: "forge",
				player: "forge-sub",
				offers: [
					{
						club: "shoal",
						fee: feeBelowClause(staffMarket()),
						clause: false,
						outcome: "refused",
					},
				],
			},
		]);
		expect(kept(game).waiting).toEqual({});
		for (const [salary, outcome] of [
			[900_000, "sold"],
			[20_000, "stayed"],
		] as const) {
			const other = staffMarket();
			const sale = wanted(other, { salary, years: 1 });
			enrich(other, "forge");
			// Nobody pays what he asks for: the club is out of money.
			if (outcome === "stayed") {
				const { finances } = careerOf(other);
				const clubs = new Map(finances?.clubs);
				const club = clubs.get("shoal");
				if (!club || !finances) throw new Error("no club");
				const wageCap = { ...club.budget.wageCap, value: 1 as never };
				clubs.set("shoal", { ...club, budget: { ...club.budget, wageCap } });
				change(other, { finances: { ...finances, clubs } });
			}
			other.send("market.answer", { offerId: sale, answer: "sell" });
			expect(kept(other).messages).toMatchObject([
				{ kind: "offers", offers: [{ outcome }] },
			]);
		}
	});

	it("tells two offers together, the sale first and as no news", () => {
		const game = staffMarket();
		const offerId = wanted(game);
		enrich(game, "sunspoke");
		const second = offerBy(game, {
			from: "sunspoke",
			player: id("forge-sub"),
			fee: feeBelowClause(game) - 1_000,
			salary: 900_000,
			years: 2,
		});
		game.told.push(...second);
		const made = second.find(({ type }) => type === "market.offerMade");
		game.send("market.answer", { offerId, answer: "sell" });
		expect(kept(game).messages).toMatchObject([
			{
				news: made?.position,
				offers: [
					{ club: "shoal", outcome: "sold" },
					{ club: "sunspoke", outcome: "expired" },
				],
			},
		]);
	});

	it("tells an offer that lapsed as the window closed", () => {
		const game = staffMarket();
		const offerId = wanted(game);
		tell(game, {
			type: "market.offerAnswered",
			day: 4,
			offerId,
			by: "club",
			answer: "expired",
		} as Told);
		const [message] = kept(game).messages;
		expect(message).toMatchObject({ day: 4, offers: [{ outcome: "expired" }] });
		// Nobody answered it, so it is news again.
		expect(message?.news).toBe(message?.position);
	});

	it("keeps a request that was met, denied or withdrawn, once all are", () => {
		const game = staffMarket();
		tell(game, asked("forge-top"), asked("forge-mid"), asked("forge-sub"));
		tell(game, resolved("forge-top", "accept"));
		tell(game, resolved("forge-mid", "withdrawn"));
		expect(kept(game).messages).toEqual([]);
		tell(game, resolved("forge-sub", "expired"));
		expect(kept(game).messages).toMatchObject([
			{
				kind: "requests",
				asks: "renew",
				players: [
					{ player: "forge-top", outcome: "met" },
					{ player: "forge-mid", outcome: "withdrawn" },
					{ player: "forge-sub", outcome: "expired" },
				],
			},
		]);
	});

	it("tells what became of another bench, a verdict and a clause", () => {
		const game = staffMarket();
		tell(game, received("shoal"), received("sunspoke"));
		tell(game, {
			type: "career.offerDeclined",
			offerId: benchOffer("shoal", 40).offerId,
		});
		tell(game, {
			type: "career.offerExpired",
			offerId: benchOffer("sunspoke", 40).offerId,
		});
		const [objective] = careerOf(game).objectives;
		tell(game, {
			type: "career.objectiveResolved",
			objective: objective?.id,
			met: false,
			placement: 3,
		} as Told);
		enrich(game, "shoal");
		const { salary = 0 } = staffContractIn(game, "bo") ?? {};
		const terms = { from: "shoal", staff: "bo", post: { role: "headCoach" } };
		const poach = (wage: number) =>
			asClub(game, offerStaffFrom, { ...terms, salary: wage, years: 3 });
		const { ask } = answersIn(poach(salary)).at(-1) ?? {};
		if (ask) poach(ask);
		expect(kept(game).messages).toMatchObject([
			{ kind: "poached", staff: "bo", club: "shoal" },
			{ kind: "objective", objective, met: false, placement: 3 },
			{ kind: "bench", club: "sunspoke", outcome: "expired" },
			{ kind: "bench", club: "shoal", outcome: "declined" },
		]);
	});
});

describe("what writes nothing, and what does (N1)", () => {
	const renewal = { player: "forge-top", fee: 0, years: 2 };

	it("keeps no answer that comes at once, unless they asked for more", () => {
		const game = staffMarket();
		enrich(game, "forge");
		game.send("market.offer", { ...renewal, salary: 9_000_000 });
		expect(contractIn(game, "forge-top")?.salary).toBe(9_000_000);
		expect(kinds(game)).toEqual([]);
	});

	it("keeps a talk they asked for more in, without calling it new", () => {
		const game = staffMarket();
		enrich(game, "forge");
		const terms = {
			player: "breakwater-sub",
			fee: 1,
			salary: 900_000,
			years: 2,
		};
		const [first] = answersIn(game.send("market.offer", terms));
		expect(first).toMatchObject({ by: "club", answer: "counter" });
		expect(kept(game)).toMatchObject({ messages: [] });
		expect(Object.values(kept(game).waiting)).toEqual([null]);
		// Nobody goes on with it, and the season ends: it lapsed.
		const year = careerOf(game).season.season?.year ?? 0;
		change(game, {
			market: { ...careerOf(game).market, negotiations: [] },
		});
		const lapsed = kept(game).messages;
		expect(lapsed).toMatchObject([
			{ kind: "talks", club: "breakwater", outcome: "expired", news: null },
		]);
		tell(game, nextSeason(game, year + 1));
		expect(kept(game).messages).toEqual(lapsed);
	});

	it("tells the answer of a free agent who took days", () => {
		const game = staffMarket();
		game.move({
			type: "contract.released",
			player: "breakwater-sub",
			team: "breakwater",
		});
		enrich(game, "forge");
		const terms = {
			player: "breakwater-sub",
			fee: 0,
			salary: 900_000,
			years: 2,
		};
		const [first] = answersIn(game.send("market.offer", terms));
		expect(first).toMatchObject({ answer: "interested" });
		expect(kinds(game)).toEqual([]);
		const { offerId } = negotiationOf(game, "breakwater-sub") ?? {};
		const withdrawn = game.told.length;
		tell(game, {
			type: "market.offerAnswered",
			offerId,
			by: "club",
			answer: "withdrawn",
		} as Told);
		expect(kinds(game)).toEqual([]);
		game.told.length = withdrawn;
		tell(game, {
			type: "market.offerAnswered",
			offerId,
			by: "player",
			answer: "accept",
			day: 3,
		} as Told);
		const [message] = kept(game).messages;
		expect(message).toMatchObject({
			kind: "talks",
			player: "breakwater-sub",
			club: null,
			salary: 900_000,
			outcome: "signed",
		});
		expect(message?.news).toBe(message?.position);
	});
});

describe("another club (G4)", () => {
	it("keeps what the club left had open, with its crest", () => {
		const game = staffMarket();
		wanted(game);
		tell(game, asked("forge-top"), received("breakwater"));
		change(game, {
			offers: [benchOffer("breakwater", 40)] as Career["offers"],
			market: {
				...careerOf(game).market,
				requests: [madeRequest({ player: "forge-top" })] as never,
			},
		});
		expect(Object.keys(kept(game).waiting)).toHaveLength(3);
		game.send("career.acceptOffer", {
			offerId: benchOffer("breakwater", 40).offerId,
		});
		const { messages, waiting } = kept(game);
		expect(waiting).toEqual({});
		expect(messages.map(({ team }) => team)).toEqual([
			"forge",
			"forge",
			"forge",
		]);
		expect(messages).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ kind: "bench", outcome: "accepted" }),
				expect.objectContaining({
					kind: "offers",
					offers: [expect.objectContaining({ outcome: "left" })],
				}),
				expect.objectContaining({
					kind: "requests",
					players: [{ player: "forge-top", outcome: "left" }],
				}),
			]),
		);
		// Back years later, the messages of then are as they were.
		tell(game, nextSeason(game, 2030));
		expect(kept(game).messages).toEqual(messages);
	});

	it("closes an unanswered offer with the sacking", () => {
		const game = staffMarket();
		wanted(game);
		tell(game, { type: "career.sacked", season: 2026, reason: "grave" });
		change(game, { sacked: { season: 2026, reason: "grave" } });
		expect(kept(game)).toMatchObject({
			waiting: {},
			messages: [
				{ kind: "offers", team: "forge", offers: [{ outcome: "left" }] },
			],
		});
	});
});

describe("facts of other versions (G3)", () => {
	it("skips what it cannot read and tells the rest", () => {
		const game = staffMarket();
		tell(game, asked("forge-top"), received("shoal"));
		const start = game.told.length;
		tell(game, resolved("forge-top", "reject"), {
			type: "career.offerDeclined",
			offerId: benchOffer("shoal", 40).offerId,
		});
		expect(kinds(game)).toEqual(["bench", "requests"]);
		// It changed after it was folded, and before.
		const changed = game.told.map((fact, i) =>
			i === start ? { ...fact, answer: "perhaps" } : fact,
		);
		const { file } = mailFileOf(game.told);
		const { state, position } = game.session();
		const reads = {
			...file,
			factsAt: mailFileOf(changed).file.factsAt,
		};
		const view = keptMail(state, reads, position);
		expect(view?.messages.map(({ kind }) => kind)).toEqual(["bench"]);
		expect(keptOf(game, changed).messages.map(({ kind }) => kind)).toEqual([
			"bench",
		]);
	});
});

describe("a page (G5)", () => {
	/** `seasons` with 45 benches turned down in each. */
	const career = (seasons: number) => {
		const game = staffMarket();
		for (let season = 0; season < seasons; season++) {
			for (let i = 0; i < 45; i++) {
				const offerId = `offer-${season}-${i}`;
				tell(
					game,
					{ ...received("shoal"), offerId },
					{ type: "career.offerDeclined", offerId },
				);
			}
			tell(game, nextSeason(game, 2027 + season));
		}
		return game;
	};

	it.each([1, 10])("reads the same facts after %i seasons", (seasons) => {
		const game = career(seasons);
		const { file, read } = mailFileOf(game.told);
		const { state, position } = game.session();
		const page = keptMail(state, file, position);
		expect(page?.messages).toHaveLength(MAIL_PAGE);
		expect(read).toHaveLength(MAIL_PAGE_FACTS);
	});

	it("goes through every message once, the newest first", () => {
		const game = career(2);
		const all: KeptMessage[] = [];
		for (let page = kept(game); ; ) {
			all.push(...page.messages);
			if (!page.next) break;
			page = keptOf(game, game.told, page.next);
		}
		expect(all).toHaveLength(90);
		expect(new Set(all.map((message) => message.id)).size).toBe(90);
		const positions = all.map((message) => message.position);
		expect(positions).toEqual([...positions].sort((a, b) => b - a));
	});

	it("ends before the facts of a long message pass the most", () => {
		const game = staffMarket();
		const players = careerOf(game)
			.contracts.flatMap((contract) =>
				"player" in contract ? [contract.player] : [],
			)
			.slice(0, 20);
		for (const until of [27, 28]) {
			tell(game, ...players.map((player) => asked(player, "renew", until)));
			tell(game, ...players.map((player) => resolved(player, "reject")));
		}
		const { file, read } = mailFileOf(game.told);
		const { state, position } = game.session();
		const page = keptMail(state, file, position);
		expect(page?.messages).toHaveLength(1);
		expect(page?.next).not.toBeNull();
		expect(read).toHaveLength(40);
	});
});

describe("what is new (G6)", () => {
	it("is what came after the mark, and nothing without one", () => {
		const game = staffMarket();
		tell(game, received("shoal"), received("sunspoke"));
		const expired = (team: string) => ({
			type: "career.offerExpired",
			offerId: benchOffer(team, 40).offerId,
		});
		tell(game, expired("shoal"));
		const mark = kept(game).end;
		tell(game, expired("sunspoke"));
		const { messages, end } = kept(game);
		const fresh = (seen?: number) =>
			messages.map((message) => isNewMail(message, seen));
		expect(fresh(mark)).toEqual([true, false]);
		expect(fresh(end)).toEqual([false, false]);
		expect(fresh()).toEqual([false, false]);
		expect(fresh(0)).toEqual([true, true]);
	});
});

describe("contracts that end (N4)", () => {
	/** The day after the last split starts, with these contracts ending. */
	function ending(...players: string[]) {
		const game = staffMarket();
		for (const contract of careerOf(game).contracts)
			if ("player" in contract)
				sign(game, contract.player, {
					untilSeason: players.includes(contract.player) ? 2026 : 2028,
				});
		change(game, {
			contracts: careerOf(game).contracts.map((contract) =>
				"staff" in contract ? { ...contract, untilSeason: 2028 } : contract,
			),
		});
		return game;
	}
	const late = (game: StaffGame) => {
		onDay(game, 300);
		tell(game, { type: "competition.seriesPending", day: 300 });
		return game;
	};

	it("are one message once the last split starts, without who asked", () => {
		const game = ending("forge-top", "forge-mid");
		onDay(game, -1);
		expect(kinds(game)).toEqual([]);
		late(game);
		expect(kept(game).messages).toMatchObject([
			{
				...{ kind: "ending", id: "ending-2026", over: false },
				...{ players: ["forge-top", "forge-mid"], staff: [] },
			},
		]);
		const asks = (...players: string[]) =>
			change(game, {
				market: {
					...careerOf(game).market,
					requests: players.map((player) => madeRequest({ player })) as never,
				},
			});
		asks("forge-top");
		expect(kept(game).messages).toMatchObject([{ players: ["forge-mid"] }]);
		asks("forge-top", "forge-mid");
		expect(kinds(game)).toEqual([]);
	});

	it("are told once more, all in one, when they leave", () => {
		const game = ending();
		tell(
			game,
			nextSeason(game, 2027),
			...["forge-top", "forge-mid"].map((player) => ({
				...{ type: "contract.expired", day: -1, player, team: "forge" },
			})),
			{ type: "contract.expired", day: -1, player: "shoal-top", team: "shoal" },
		);
		expect(kept(game).messages).toMatchObject([
			{
				...{ kind: "ending", over: true },
				...{ players: ["forge-top", "forge-mid"], staff: [] },
			},
		]);
	});
});

it("folds the same whatever the commands (G2)", async () => {
	const game = busyMarket();
	const [sample] = await fc.sample(marketSteps, { numRuns: 1, seed: 3 });
	for (const next of sample ?? []) takeStep(game, next);
	const facts: Fact[] = game.told;
	await fc.assert(
		fc.property(
			fc.uniqueArray(fc.nat({ max: facts.length }), { maxLength: 12 }),
			(cuts) => {
				expect(foldedIn(facts, cuts)).toEqual(foldedIn(facts, []));
			},
		),
		{ numRuns: 50 },
	);
});

/** The rows and the context after folding `facts` cut at each of `cuts`. */
function foldedIn(facts: readonly Fact[], cuts: readonly number[]) {
	const bounds = [0, ...[...cuts].sort((a, b) => a - b), facts.length];
	const rows = new Map<string, MailRow>();
	let context: MailContext | undefined;
	for (let i = 1; i < bounds.length; i++) {
		const next = foldMail(
			facts.slice(bounds[i - 1], bounds[i]) as never,
			context,
		);
		for (const id of next.gone) rows.delete(id);
		for (const row of next.rows) rows.set(row.id, row);
		context = JSON.parse(JSON.stringify(next.context));
	}
	return { context, rows: [...rows.values()].sort(byNewestMail) };
}
