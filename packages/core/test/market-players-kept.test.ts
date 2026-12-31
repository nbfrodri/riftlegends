import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import {
	type MarketGame,
	marketCareer,
	offerBy,
	sign,
} from "../career/market.fixtures";
import { closeWindows, staffMarket } from "../career/staff-market.fixtures";

// The queries of the contract tab also answer for the staff (#1944). Every
// player still gets the answers he got before, byte for byte: the digests are
// of the core without the staff.

const PLAYERS = [
	"shoal-sub",
	"shoal-top",
	"breakwater-mid",
	"forge-mid",
	"forge-sub",
	"nobody",
];

/** Everything the four queries say of each player. */
function said(game: MarketGame) {
	const answers = PLAYERS.map((player) => [
		player,
		...["outlook", "opening", "opinions"].map((query) =>
			game.query(`market.${query}`, { player }),
		),
		...[0, 250_000].map((fee) =>
			game.query("market.quote", { player, fee, salary: 90_000, years: 2 }),
		),
	]);
	// What a signing does to the user's pairs came later (#2259).
	const text = JSON.stringify(answers, (key, value) =>
		key === "chemistry" ? undefined : value,
	);
	return createHash("sha256").update(text).digest("hex");
}

const talking = () => {
	const game = marketCareer({ free: true });
	const offer = { salary: 20_000, years: 2 };
	for (const [player, fee] of [
		["shoal-sub", 0],
		["shoal-top", 1_000],
		["forge-mid", 0],
	] as const)
		game.send("market.offer", { player, fee, ...offer });
	offerBy(game, {
		from: "shoal",
		player: "forge-sub" as never,
		fee: 1_000,
		...offer,
	});
	return game;
};
const closed = () => {
	const game = marketCareer({ personality: "loyal" });
	sign(game, "forge-mid", { untilSeason: 2026 });
	closeWindows(game);
	return game;
};

it.each([
	[
		"as the career starts",
		() => marketCareer(),
		"62acf3f7e1a9268551708d11c718b06d4eb7c459322479f4bb20a07199e5285a",
	],
	[
		"with offers under way",
		talking,
		"3730769ead87aea0ac125ab5c21e7332e68e4d44002c5b4bbc9c3a1f13da9c2f",
	],
	[
		"with the window closed",
		closed,
		"de80a79051e7309db81de9a534ca8fe774f4b82a883702b0dbfad2668655cb98",
	],
	[
		"in a league with staff to hire",
		() => staffMarket(),
		"a565a52cbc6bdfa455c2e22ce026c2b6bbf15705642e496485123cd567d40f16",
	],
])("says the same of the players %s", (_, start, digest) => {
	expect(said(start())).toBe(digest);
});
