import type { PlayerPast } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { PlayerHonours } from "../src/renderer/database/player-honours";
import type { CoreApi } from "../src/shared/bridge";
import { hostCore, renderWithCore } from "./season-core";

// Plan 27, R2 and R3 (#1721): what a player won, on their card in a career.

afterEach(cleanup);

const result = (event: "worlds" | "msi" | "league", year: number) => ({
	event,
	year,
	competition: `${event} ${year}`,
	team: "SK Telecom T1",
	club: "T1",
});
const none = { titles: [], lostFinals: [], awards: [], starterYears: [] };
const won: PlayerPast = {
	real: {
		titles: [
			result("league", 2013),
			result("worlds", 2013),
			result("league", 2015),
			result("worlds", 2015),
			result("msi", 2016),
		],
		lostFinals: [result("worlds", 2017)],
		awards: [
			{ year: 2013, event: "league", competition: "x", award: "leagueMvp" },
			{ year: 2016, event: "msi", competition: "x", award: "finalsMvp" },
		],
		starterYears: [2013],
	},
	career: { ...none, titles: [result("league", 2027)] },
};

async function show(past: PlayerPast, locale = "es-ES") {
	const core: CoreApi = {
		...hostCore(),
		query: async () => ({ ok: true, view: past }),
	};
	await renderWithCore(
		<PlayerHonours sessionId={1} player="Faker" />,
		core,
		locale,
	);
	const region = await screen.findByRole("region", {
		name: locale === "es-ES" ? "Palmarés" : "Honours",
	});
	return region;
}

test("R2: the real titles and those of the career apart, and the total of both", async () => {
	const region = await show(won);
	expect(
		await within(region).findByText("2 Worlds, 1 MSI y 3 ligas"),
	).toBeTruthy();
	const before = within(region).getByRole("group", {
		name: "Antes de la carrera",
	});
	expect(before.textContent).toBe("Antes de la carrera5");
	const during = within(region).getByRole("group", { name: "En la carrera" });
	expect(during.textContent).toBe("En la carrera1");
});

test("R2: the lost finals and awards are in the tooltip, with the source of the real ones", async () => {
	const region = await show(won);
	await within(region).findByText("2 Worlds, 1 MSI y 3 ligas");
	const user = userEvent.setup();
	await user.tab();
	const tooltip = await screen.findByRole("tooltip");
	expect(tooltip.textContent).toContain(
		"2 Worlds, 1 MSI y 2 ligas. Finales perdidas: 1. Premios: 2.",
	);
	expect(tooltip.textContent).toContain("Leaguepedia");
});

test("R3: without real honours the card says so, and the career's are the same", async () => {
	const region = await show({ ...won, real: null });
	expect(await within(region).findByText("1 liga")).toBeTruthy();
	expect(
		within(region).getByText("Sin datos anteriores a la carrera"),
	).toBeTruthy();
	expect(
		within(region).getByRole("group", { name: "En la carrera" }).textContent,
	).toBe("En la carrera1");
});

test("a player who won nothing, in English", async () => {
	const region = await show({ real: none, career: none }, "en-US");
	expect(await within(region).findByText("No titles")).toBeTruthy();
	expect(
		within(region).getByRole("group", { name: "In the career" }).textContent,
	).toBe("In the career0");
});
