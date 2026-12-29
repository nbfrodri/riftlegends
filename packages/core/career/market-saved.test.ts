import { checkSavedCareer } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { noPackagedContent } from "./career.fixtures";
import { careerOf, marketCareer } from "./market.fixtures";
import { NO_MARKET } from "./market-empty";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";

// The market in the career's file (plan 17, #1617).

const SUB = "shoal-sub";
const low = { player: SUB, fee: 0, salary: 20_000, years: 2 };

/** Reads the career back with its market changed by `edit`. */
function readWith(edit: (market: Record<string, unknown>) => unknown) {
	const game = marketCareer();
	game.send("market.offer", low);
	const { state } = game.session();
	const { series, state: json } = saveCareer(state);
	const saved = JSON.parse(json);
	const checked = checkSavedCareer(
		parseCareer({
			content: careerContent(state),
			state: JSON.stringify({ ...saved, market: edit(saved.market) }),
			series,
		}),
	);
	return {
		market:
			checked &&
			readCareer(noPackagedContent, checked, undefined).career?.market,
		live: careerOf(game).market,
	};
}

it("comes back as it was, and empty for a career saved before it", () => {
	const { market, live } = readWith((saved) => saved);
	expect(live.negotiations).toHaveLength(1);
	expect(market).toEqual(live);
	expect(readWith(() => undefined).market).toEqual(NO_MARKET);
	// A career saved before the requests (#1618).
	const older = ({
		negotiations,
		unsettled,
		joined,
	}: object & Record<string, unknown>) => ({
		negotiations,
		unsettled,
		joined,
	});
	expect(readWith(older).market).toEqual(live);
});

it("is not a career of this build with a market of someone it does not have", () => {
	const offerWith = (change: object) =>
		readWith(({ negotiations, ...market }) => ({
			...market,
			negotiations: (negotiations as object[]).map((offer) => ({
				...offer,
				...change,
			})),
		})).market;
	expect(offerWith({})).toBeDefined();
	for (const damage of [
		{ player: "someone" },
		{ from: "someone" },
		{ to: "someone" },
		{ round: 4 },
		{ status: "lost" },
	])
		expect(offerWith(damage)).toBeUndefined();
	expect(
		readWith((market) => ({ ...market, unsettled: ["someone"] })).market,
	).toBeUndefined();
	expect(
		readWith((market) => ({ ...market, joined: { someone: 2026 } })).market,
	).toBeUndefined();
	const request = { kind: "leave", window: 0, until: 27, status: "open" };
	for (const damage of [
		{ requests: [{ ...request, player: "someone" }] },
		{ listed: ["someone"] },
		{ extended: ["someone"] },
		{ treatment: { someone: 1 } },
	])
		expect(
			readWith((market) => ({ ...market, ...damage })).market,
		).toBeUndefined();
});
