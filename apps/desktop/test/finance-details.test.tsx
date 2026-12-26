import type { CareerFinances } from "@rift-legends/contracts";
import { cleanup } from "@testing-library/react";
import * as fc from "fast-check";
import { afterEach, expect, test } from "vitest";
import type { FigureDetail } from "../src/renderer/careers/figure";
import {
	type FinanceDetails,
	useFinanceDetails,
} from "../src/renderer/careers/finance-details";
import { seasonFlow } from "../src/renderer/careers/finance-flow";
import { currency } from "../src/renderer/settings/currency";
import { renderInLocale } from "./render-in-locale";
import { recounted } from "./with-finances";

// #1622: in euros every line is rounded, and still the lines of a tooltip add
// up to the figure they explain.

afterEach(() => {
	cleanup();
	currency.set("usd");
});

const amount = fc.integer({ min: 0, max: 3_000_000 });
const season = fc
	.record({
		fans: amount,
		sponsorship: amount,
		distribution: amount,
		prizes: amount,
		base: amount,
		cut: amount,
		carryover: amount,
		granted: amount,
		sale: amount,
		transfer: amount,
		buyout: amount,
		release: amount,
		held: amount,
		cap: fc.integer({ min: 1_000_000, max: 9_000_000 }),
		league: fc.option(fc.integer({ min: 1_000_000, max: 9_000_000 })),
		players: amount,
		staff: amount,
		offered: amount,
	})
	.map((of): CareerFinances => {
		const cut = Math.min(of.cut, of.base);
		const budget = of.base - cut + of.carryover + of.granted;
		const wages = of.players + of.staff;
		return recounted({
			season: 2026,
			team: "forge",
			income: {
				value: of.fans + of.sponsorship + of.distribution + of.prizes,
				parts: {
					fans: of.fans,
					sponsorship: of.sponsorship,
					distribution: of.distribution,
					prizes: of.prizes,
				},
			},
			transferBudget: {
				value: budget,
				parts: {
					base: of.base,
					objectives: 0 - cut,
					carryover: of.carryover,
					granted: of.granted,
				},
			},
			wageCap: { value: of.cap, parts: { base: of.cap, leagueMinimum: 0 } },
			wages: { value: wages, parts: { players: of.players, staff: of.staff } },
			contracts: [],
			moved: {
				sale: of.sale,
				transfer: of.transfer,
				buyout: of.buyout,
				release: of.release,
			},
			reserved: { transfers: of.held, wages: of.offered },
			left: {
				transfers:
					budget + of.sale - of.transfer - of.buyout - of.release - of.held,
				wages: of.cap - wages - of.offered,
			},
			leagueCap:
				of.league === null
					? null
					: {
							value: of.league,
							estimated: true,
							left: of.league - wages - of.offered,
						},
			request: null,
			canAsk: null,
		} as unknown as CareerFinances);
	});

const euros = (text: string) => Number(text.replace(/\D/g, ""));
/** What the lines of `keys` add up to; those of `minus` are taken away. */
const total = ({ lines = [] }: FigureDetail, minus: readonly string[] = []) =>
	lines
		.filter(({ part }) => !part)
		.reduce(
			(sum, { key, amount }) =>
				sum + (minus.includes(key) ? -1 : 1) * euros(amount),
			0,
		);

const seen: { finances: CareerFinances; details: FinanceDetails }[] = [];
function Read({ samples }: { samples: readonly CareerFinances[] }) {
	return samples.map((finances, i) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: samples never move.
		<ReadOne key={i} finances={finances} />
	));
}
function ReadOne({ finances }: { finances: CareerFinances }) {
	const details = useFinanceDetails(finances, seasonFlow(finances));
	seen.push({ finances, details });
	return null;
}

test("in euros, the lines of every tooltip add up to its figure", async () => {
	currency.set("eur");
	const samples = await fc.sample(season, { numRuns: 200, seed: 1622 });
	seen.length = 0;
	await renderInLocale(<Read samples={samples} />, "es-ES");
	expect(seen).toHaveLength(samples.length);
	for (const { finances, details } of seen) {
		const flow = seasonFlow(finances);
		const figures = [
			details.total(),
			...flow.sources.map(details.source),
			...flow.pots.filter(({ key }) => key !== "wages").map(details.pot),
			...flow.uses.map(details.use),
		].filter(({ lines = [] }) => lines.length > 0);
		for (const figure of figures)
			expect(total(figure), figure.label).toBe(euros(figure.value));

		// The caps are not summed: only the one that counts, less what is used.
		const { by, left } = finances.wageLimit;
		const wages = details.limit("wages");
		const cap = wages.lines?.find(({ key }) => key === `${by}Cap`);
		const rest = wages.lines?.filter(({ key }) =>
			["signed", "reserved"].includes(key),
		);
		expect(
			euros(cap?.amount ?? "") - total({ ...wages, lines: rest ?? [] }),
			"wages",
		).toBe(Math.sign(left) * euros(wages.value));

		const transfers = details.limit("transfers");
		expect(Math.abs(total(transfers, ["spent", "reserved"])), "transfers").toBe(
			euros(transfers.value),
		);
	}
});
