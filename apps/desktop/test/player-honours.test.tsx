import type { PlayerPast } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { PlayerHonours } from "../src/renderer/database/player-honours";
import type { CoreApi } from "../src/shared/bridge";
import { renderWithCore } from "./season-core";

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
	const kinds: string[] = [];
	const core: CoreApi = {
		open: async () => ({ ok: true, sessionId: 1 }),
		end: async () => ({ ok: true }),
		send: async () => {
			throw new Error("no commands");
		},
		query: async (request) => {
			kinds.push(request.kind);
			return { ok: true, view: past };
		},
	} as CoreApi;
	await renderWithCore(
		<PlayerHonours sessionId={1} player="Faker" />,
		core,
		locale,
	);
	const region = await screen.findByRole("region", {
		name: locale === "es-ES" ? "Palmarés" : "Honours",
	});
	return { region, kinds };
}

test("R2: the real titles and those of the career apart, and the total of both", async () => {
	const { region } = await show(won);
	expect(await within(region).findByText("6 títulos")).toBeTruthy();
	const before = within(region).getByRole("group", {
		name: "Antes de la carrera",
	});
	expect(before.textContent).toContain("2 Worlds, 1 MSI y 2 ligas");
	const during = within(region).getByRole("group", { name: "En la carrera" });
	expect(during.textContent).toContain("1 liga");
});

test("R2: the lost finals and awards are in the tooltip, with the source of the real ones", async () => {
	const { region } = await show(won);
	await within(region).findByText("6 títulos");
	const user = userEvent.setup();
	await user.tab();
	const tooltip = await screen.findByRole("tooltip");
	expect(tooltip.textContent).toContain("Finales perdidas: 1. Premios: 2.");
	expect(tooltip.textContent).toContain("Leaguepedia");
});

test("R3: without real honours the card says so, and the career's are the same", async () => {
	const { region } = await show({ ...won, real: null });
	expect(await within(region).findByText("1 título")).toBeTruthy();
	expect(
		within(region).getByText("Sin datos anteriores a la carrera"),
	).toBeTruthy();
	expect(
		within(region).getByRole("group", { name: "En la carrera" }).textContent,
	).toContain("1 liga");
});

test("a player who won nothing, in English", async () => {
	const { region } = await show({ real: none, career: none }, "en-US");
	expect(await within(region).findByText("0 titles")).toBeTruthy();
	expect(within(region).getAllByText("No titles")).toHaveLength(2);
});
