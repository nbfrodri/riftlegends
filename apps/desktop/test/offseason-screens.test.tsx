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

/** The Market in November 2026, with an offer of Shoal's to answer. */
async function openNovember() {
	const [id = ""] = careers.create({ name: "Forge", bench: true });
	careers.playSeason(id);
	careers.edit(id, (state) => {
		state.sacked = null;
		state.offers = [];
	});
	careers.nextSeason(id);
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
	const { user, sidebar } = await openNovember();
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
	const { user } = await openNovember();
	await user.click(screen.getByRole("radio", { name: /Negociaciones/ }));
	const turn = await screen.findByRole("region", { name: "Te toca responder" });
	expect(plain(turn.textContent)).toMatch(/\d+ ene/);
});
