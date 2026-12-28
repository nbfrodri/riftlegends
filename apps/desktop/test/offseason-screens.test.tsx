import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { plain, rowOf } from "./open-market";
import { offer } from "./seed-market";

// The offseason before 1 January (#1741), with the real core: in November 2026
// the career plays the season of 2027, whose years and days its screens tell.

vi.setConfig({ testTimeout: 60_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const careers = careersCore();

/** A closed career in November 2026, on the day the season of 2027 opens. */
function inNovember() {
	const [id = ""] = careers.create({ name: "Forge", bench: true });
	careers.playSeason(id);
	careers.edit(id, (state) => {
		state.sacked = null;
		state.offers = [];
	});
	careers.send(id, "career.nextSeason", {});
	return id;
}

/** Its Market, with an offer of Shoal's to answer. */
async function openMarket() {
	const id = inNovember();
	careers.edit(id, ({ market }) => {
		market.negotiations = [offer({ season: 2027, player: "forge-top" })];
	});
	const opened = await openCareer(careers);
	await opened.user.click(
		opened.sidebar.getByRole("button", { name: "Mercado" }),
	);
	await screen.findByRole("table");
	return opened;
}

test("the Market counts from the season in play, not from the date", async () => {
	const { user, sidebar } = await openMarket();
	expect(sidebar.getByText(/2026/)).toBeTruthy();
	await user.click(rowOf("breakwater sub"));
	const card = within(await screen.findByRole("dialog"));
	await user.click(card.getByText("Contrato"));
	await user.click(await card.findByRole("button", { name: "Ofrecer" }));
	const years = await card.findByRole("group", { name: /Años/ });
	expect(
		within(years)
			.getAllByRole("radio")
			.map((year) => year.getAttribute("aria-label")),
	).toEqual(["Hasta 2027", "Hasta 2028", "Hasta 2029"]);
});

test("a deadline of January is still to come in November", async () => {
	const { user } = await openMarket();
	await user.click(screen.getByRole("radio", { name: /Negociaciones/ }));
	const turn = await screen.findByRole("region", { name: "Te toca responder" });
	expect(plain(turn.textContent)).toMatch(/\d+ ene/);
});

test("a club taken as the season opens is reached in November, and the other is left with no row", async () => {
	const id = inNovember();
	const taken = { offerId: "o1", team: "shoal", expires: 0 };
	careers.edit(id, (state) => {
		state.offers = [{ ...taken, kind: "preseason" }];
	});
	careers.send(id, "career.acceptOffer", { offerId: "o1" });
	const { user, sidebar } = await openCareer(careers);
	await user.click(sidebar.getByRole("button", { name: "Tu trayectoria" }));
	const clubs = within(await screen.findByRole("region", { name: "Clubes" }));
	const rows = clubs.getAllByRole("row").slice(1);
	expect(rows.map((row) => plain(row.textContent).slice(0, 60))).toEqual([
		expect.stringMatching(/^2027Shoal.*Llegaste el .*17 nov/),
		expect.stringMatching(/^2026Forge/),
	]);
});
