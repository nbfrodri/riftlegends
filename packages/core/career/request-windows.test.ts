import type { PlayerRequest } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
	sackable,
} from "./career.fixtures";
import {
	careerOf,
	change,
	type MarketGame,
	marketCareer,
	marketOf,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { followRequests } from "./requests";

// The openings and the closings of the players' requests while the season is
// played (plan 17, R1 to R4; #1618), whichever command plays each day.

const requested = (facts: readonly Fact[]) =>
	facts
		.filter(({ type }) => type === "player.requested")
		.map(({ position: _, ...fact }) => fact);

/** The league in two splits: a window opens on 35, a day without series between 14 and 42. */
function twoSplits(game: MarketGame) {
	const { season } = careerOf(game);
	if (!season.season) throw new Error("no season");
	const { history, formats } = sackable(season.season.formats);
	change(game, {
		history,
		season: { ...season, season: { ...season.season, formats } },
	});
}
const dayIn = (game: MarketGame) =>
	game.query("season.overview", {}).day as number;

const eves = new Map<string, ReturnType<MarketGame["session"]>>();
/** `team`'s career with the first split over, before the window opens. */
function betweenSplits(team = "forge") {
	const game = marketCareer({ team });
	const eve = eves.get(team);
	if (eve) game.restore(eve);
	else {
		twoSplits(game);
		playToTheEnd(
			game,
			team,
			() => 100,
			() => dayIn(game) === 35,
		);
		eves.set(team, game.session());
	}
	return game;
}

describe("a window that opens on a day without series", () => {
	it("is a real one of these careers", () => {
		const { season, day } = marketOf(betweenSplits());
		expect(day).toBe(14);
		expect(seasonWindows(season).map(({ openDay }) => openDay)).toEqual([
			-44, 35,
		]);
	});

	// Two of them play the first series of the day.
	it.each(["forge", "shoal", "breakwater", "sunspoke"])(
		"has %s's players ask the same however the day is played",
		(team) => {
			const askedWith = (batch: number) => {
				const game = betweenSplits(team);
				const facts = playToTheEnd(
					game,
					team,
					() => batch,
					() => dayIn(game) > 42,
				);
				return requested(facts);
			};
			const whole = askedWith(100);
			expect(whole).toContainEqual(
				expect.objectContaining({
					player: `${team}-sub`,
					kind: "renew",
					// Four weeks from the opening, not from the next series.
					until: 63,
				}),
			);
			expect(askedWith(1)).toEqual(whole);
			expect(askedWith(2)).toEqual(whole);
		},
	);

	it("is not asked again after opening the career", () => {
		const game = betweenSplits();
		const playPast = (day: number) =>
			playToTheEnd(
				game,
				"forge",
				() => 100,
				() => dayIn(game) > day,
			);
		expect(requested(playPast(35))).not.toEqual([]);
		const session = game.session();
		const { setup } = session.state;
		game.restore({ ...session, state: { ...reread(session.state), setup } });
		change(game, { market: { ...careerOf(game).market, requests: [] } });
		const facts = playPast(42);
		expect(facts).not.toEqual([]);
		expect(requested(facts)).toEqual([]);
		// The AI clubs hear theirs apart (#1763).
		const { requests } = careerOf(game).market;
		expect(requests.filter(({ player }) => /^forge-/.test(player))).toEqual([]);
	});

	it("starts again from the first one in the next season", () => {
		const game = betweenSplits();
		playToTheEnd(game, "forge", () => 100);
		expect(careerOf(game).market.askedWindow).toBe(1);
		game.send("career.nextSeason", {});
		expect(careerOf(game).market.askedWindow).toBe(0);
	});

	it("has passed for the players of a club the user joins later", () => {
		const game = betweenSplits();
		playToTheEnd(
			game,
			"forge",
			() => 100,
			() => dayIn(game) > 42,
		);
		const offer = { offerId: "o1", team: "shoal", expires: 90 };
		change(game, {
			offers: [{ ...offer, kind: "vacancy" }] as never,
			market: { ...careerOf(game).market, askedWindow: 0 },
		});
		const facts = game.send("career.acceptOffer", { offerId: "o1" });
		expect(requested(facts)).toEqual([]);
		expect(careerOf(game).market.askedWindow).toBe(1);
	});
});

/** Sunspoke, who plays the last series of the first split, loses them all. */
function sunspokeLast() {
	const { match, ...content } = forgeAt()();
	const players = match.players.map((player) => ({
		...player,
		...(player.id.startsWith("sunspoke-") && {
			attributes: Object.fromEntries(
				Object.keys(player.attributes).map((key) => [key, 0]),
			) as typeof player.attributes,
		}),
	}));
	return { ...content, match: { ...match, players } };
}

describe("a user sacked with requests open", () => {
	const open: PlayerRequest = {
		player: "forge-top" as PlayerRequest["player"],
		kind: "leave",
		window: 0,
		until: 999,
		status: "open",
	};
	const withdrawn = {
		type: "player.requestResolved",
		player: "forge-top",
		kind: "leave",
		answer: "withdrawn",
	};
	const waiting = (game: MarketGame, player: string = open.player) =>
		change(game, {
			market: {
				...careerOf(game).market,
				requests: [{ ...open, player: player as typeof open.player }],
			},
		});

	it("by their own series, has none to answer", () => {
		const game = careerCore({ fictional: sunspokeLast });
		game.send("career.create", {
			team: "sunspoke",
			content: "fictional",
			seed: 7,
		});
		twoSplits(game);
		change(game, {
			history: [{ season: 2025, objectives: [{ id: "x", met: false }] }],
			objectives: [
				{
					id: "spring",
					kind: "placement",
					competition: "rift-league",
					split: "spring",
					target: "final",
				} as never,
			],
		});
		waiting(game, "sunspoke-top");
		let last = "";
		const send: typeof game.send = (kind, payload) => {
			if (!careerOf(game).sacked) last = kind;
			return game.send(kind, payload);
		};
		const facts = playToTheEnd({ ...game, send }, "sunspoke", undefined, () =>
			Boolean(careerOf(game).sacked),
		);
		expect(facts.some(({ type }) => type === "career.sacked")).toBe(true);
		expect(["match.play", "season.simulateSeries"]).toContain(last);
		expect(facts).toContainEqual(
			expect.objectContaining({ ...withdrawn, player: "sunspoke-top" }),
		);
		const view = game.query("career.overview", {});
		expect(view.sacked).toBeTruthy();
		expect(view).not.toHaveProperty("requests");
	});

	it("in the middle of a day, does not wait for its end", () => {
		const game = betweenSplits();
		waiting(game);
		const before = careerOf(game);
		const career = {
			...before,
			sacked: { season: 2026, reason: "trust" } as never,
			season: { ...before.season, dayLog: { day: 14 } as never },
		};
		expect(followRequests(before, career).facts).toEqual([withdrawn]);
	});
});
