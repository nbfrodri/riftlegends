import { type MarketMoves, marketMoves } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import { openMarket, plain, type Setup } from "./open-market";

// Who gets stronger (plan 17, V1; #1888): the moves of the clubs of a league,
// with the real core and a fictional career of four clubs.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const move = (
	player: string,
	from: string | null,
	to: string | null,
	fee = 0,
	kind = "upgrade",
	profile: string | null = null,
) => ({ player, from, to, fee, day: 4, reason: { kind, profile } });

async function openMoves(moves: object[], setup: Setup = {}) {
	const opened = await openMarket({
		moves: (view): MarketMoves =>
			marketMoves.parse({
				...view,
				leagues: [{ league: "LCK", since: -45 }],
				moves,
			}),
		...setup,
	});
	const name = setup.locale === "en-US" ? "Moves" : "Movimientos";
	await opened.user.click(screen.getByRole("radio", { name }));
	return opened;
}
const club = async (name: string) =>
	within(await screen.findByRole("listitem", { name }));
const wall = async (name: string, side: "Llegan" | "Se van") =>
	within((await club(name)).getByRole("list", { name: side }))
		.queryAllByRole("button")
		.map((button) => button.getAttribute("aria-label"));
/** The foot, which opens the card. */
const foot = () =>
	screen.getByRole("button", { name: /^(?=.*\bDe\b)(?=.*\bA\b)/ });

describe("who gets stronger (V1)", () => {
	const buy = move("shoal-top", "shoal", "forge", 560_000, "yours");
	const swap = move(
		"breakwater-mid",
		"breakwater",
		"sunspoke",
		2_450_000,
		"vacancy",
		"winNow",
	);

	test("puts who joins above and who leaves below, by what they spent", async () => {
		await openMoves([buy, swap]);
		expect(await wall("Forge", "Llegan")).toEqual(["Brinejack, Tu oferta"]);
		expect(await wall("Shoal", "Se van")).toEqual(["Brinejack, Tu oferta"]);
		expect(await wall("Shoal", "Llegan")).toEqual([]);
		const clubs = screen
			.getAllByRole("listitem")
			.flatMap((item) => item.getAttribute("aria-label") ?? []);
		expect(clubs.slice(0, 2)).toEqual(["Sunspoke", "Forge"]);
		expect(plain((await club("Forge")).getByText(/M\$/).textContent)).toBe(
			"0,56 M$",
		);
		expect((await club("Shoal")).getByText("Sin gasto")).toBeTruthy();
		expect(
			screen.getByText((_, node) =>
				node?.tagName === "P"
					? plain(node.textContent) ===
						"2 fichajes por 3,01 M$ desde el 17 de noviembre"
					: false,
			),
		).toBeTruthy();
	});

	test("the foot tells the dearest, and then the one chosen", async () => {
		const { user } = await openMoves([buy, swap]);
		await club("Forge");
		expect(plain(foot().textContent)).toContain(
			"Necesitaban un Mid, y quieren ganar ya",
		);
		expect(plain(foot().textContent)).toContain("2,45 M$ 5 ene");
		const [chosen] = (await club("Forge")).getAllByRole("button");
		if (!chosen) throw new Error("no face");
		chosen.focus();
		await user.keyboard("{Enter}");
		expect(chosen.getAttribute("aria-pressed")).toBe("true");
		expect(plain(foot().textContent)).toContain("Tu oferta");
	});

	test("opens the card on the contract, and the focus returns", async () => {
		const { user } = await openMoves([buy]);
		await club("Forge");
		const trigger = foot();
		await user.click(trigger);
		const dialog = await screen.findByRole("dialog");
		const view = within(dialog).getByRole("radio", { name: "Contrato" });
		expect((view as HTMLInputElement).checked).toBe(true);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(document.activeElement).toBe(trigger));
	});

	test.each<[string, ReturnType<typeof move>, string]>([
		[
			"a free agent",
			move("shoal-top", null, "forge", 0, "vacancy"),
			"De Libre A Forge Libre, y necesitaban un Top Gratis",
		],
		[
			"a release",
			move("shoal-top", "shoal", null, 0, "released"),
			"De Shoal A Libre Rescindieron su contrato 5 ene",
		],
		[
			"a contract not renewed",
			move("shoal-top", "shoal", null, 0, "letGo", "saver"),
			"No le renovaron: su manager cuida el gasto",
		],
		[
			"a release to make room",
			move("shoal-top", "shoal", null, 0, "room"),
			"Rescindieron su contrato para hacer sitio",
		],
		[
			"a young signing",
			move("shoal-top", "shoal", "forge", 0, "potential", "youth"),
			"Joven, con margen para crecer Gratis",
		],
		[
			"an old fact",
			{
				...move("shoal-top", "shoal", "forge", 0, "unknown"),
				day: null as never,
			},
			"Cambia de club Gratis",
		],
	])("tells %s", async (_, told, text) => {
		await openMoves([told]);
		await club("Forge");
		expect(plain(foot().textContent).replace(/\s+/g, " ")).toContain(text);
	});

	test("with many, their names are in the tooltip and in the label", async () => {
		const many = ["top", "jungle", "mid"].map((role) =>
			move(`shoal-${role}`, "shoal", "forge", 0),
		);
		const { user } = await openMoves(many);
		const [face] = (await club("Forge")).getAllByRole("button");
		if (!face) throw new Error("no face");
		expect(face.textContent).toBe("");
		await user.tab();
		face.focus();
		const tip = await screen.findByRole("tooltip");
		expect(tip.textContent).toBe(face.getAttribute("aria-label"));
	});

	test("nobody yet: says what each club will show", async () => {
		await openMoves([]);
		await screen.findByRole("heading", { name: "Nadie se ha movido todavía" });
		expect(screen.getByText("Desde el 17 de noviembre")).toBeTruthy();
	});

	test("in English too", async () => {
		await openMoves([swap], { locale: "en-US" });
		expect(
			await screen.findByText(
				/They needed a player for Mid, and they want to win now/,
			),
		).toBeTruthy();
	});
});
