import type { ElectronApplication, Page } from "@playwright/test";
import type { CoreBridge } from "../src/main/core-bridge";
import { expect, test } from "./fixtures";
import { makeDraftMoves, seedNextSeries } from "./quick-draft-flow";

declare const riftCore: CoreBridge;

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

/**
 * A season fixture or a tournament pair can list the user's team second; the
 * quick draft always lists it first. Reverse the next `series.start` so the
 * quick draft plays in that order.
 */
async function userTeamSecond(app: ElectronApplication) {
	await app.evaluate(() => {
		const { send } = riftCore;
		riftCore.send = (body) => {
			const command = JSON.parse(body);
			if (command.kind !== "series.start") return send(body);
			riftCore.send = send;
			command.payload.teams.reverse();
			command.payload.ai.reverse();
			return send(JSON.stringify(command));
		};
	});
}

/** Each lane of the header score: its team, its map side and its filled segments. */
async function lanes(page: Page) {
	const score = page.getByRole("group", { name: "Marcador de la serie" });
	const lane = (index: number) => score.locator("[data-wins]").nth(index);
	const read = async (index: number, side: "blue" | "red") => ({
		team: (await lane(index).getAttribute("data-wins")) ?? "",
		side,
		filled: await lane(index)
			.locator("[data-won]")
			.evaluateAll((segments) => segments.map((s) => s.className)),
	});
	// On a map's result the header keeps that map's sides: blue on the left.
	return [await read(0, "blue"), await read(1, "red")] as const;
}

const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) =>
	page.getByRole("heading", { level: 1, name, exact: true });

test("the header score fills the map winner's lane in its side colour after every map", async ({
	electronApp,
	appWindow: page,
}) => {
	test.setTimeout(240_000);
	await seedNextSeries(electronApp, 198);
	await userTeamSecond(electronApp);
	await button(page, "Draft rápido").click();
	await expect(heading(page, "Configurar serie")).toBeVisible();
	await page.getByRole("radio", { name: "Bo3" }).check({ force: true });
	const mine = (
		(await page.getByRole("combobox", { name: "Mi equipo" }).textContent()) ??
		""
	).trim();
	await button(page, "Empezar serie").click();

	const wins = new Map<string, number>();
	const sidesWon: string[] = [];
	const blueTeams: string[] = [];
	for (let game = 1; game <= 3; game++) {
		await expect(heading(page, "Lado y orden")).toBeVisible();
		// Take the other side than the last map's whenever the user picks a side.
		const radios = page.getByRole("radiogroup").getByRole("radio");
		await expect(radios.first()).toBeVisible();
		const previous = blueTeams.at(-1);
		const side = page.getByRole("radio", {
			name: previous === mine ? "Lado rojo" : "Lado azul",
		});
		if ((await side.count()) > 0) await side.check({ force: true });
		else await radios.last().check({ force: true });
		await button(page, "Confirmar decisión").click();
		await button(page, "Ir al draft").click();
		await expect(heading(page, "Draft")).toBeVisible();
		await makeDraftMoves(page);
		await expect(heading(page, "Roles")).toBeVisible();
		await button(page, "Confirmar reparto").click();
		await expect(heading(page, "Plan de partida")).toBeVisible();
		await button(page, "Jugar").click();
		await button(page, "Saltar al final").click();
		await button(page, "Ver resultado").click();
		await expect(heading(page, "Resultado")).toBeVisible();

		const victory = page.getByRole("heading", {
			level: 2,
			name: /^Victoria de /,
		});
		const winner = ((await victory.getAttribute("aria-label")) ?? "").replace(
			/^Victoria de /,
			"",
		);
		wins.set(winner, (wins.get(winner) ?? 0) + 1);
		const [blue, red] = await lanes(page);
		blueTeams.push(blue.team);
		sidesWon.push(winner === blue.team ? "blue" : "red");
		await expect(
			page
				.getByRole("group", { name: "Marcador de la serie" })
				.getByRole("img", {
					name: `Serie: ${blue.team} ${wins.get(blue.team) ?? 0}, ${red.team} ${wins.get(red.team) ?? 0}, al mejor de 3`,
					exact: true,
				}),
		).toBeVisible();
		// Each lane shows its own team's wins, in that team's side colour.
		for (const lane of [blue, red]) {
			expect(lane.filled).toHaveLength(wins.get(lane.team) ?? 0);
			for (const segment of lane.filled)
				expect(segment).toMatch(new RegExp(`\\bbg-side-${lane.side}\\b`));
		}
		if (
			sidesWon.at(-1) === "red" &&
			(wins.get(red.team) ?? 0) > (wins.get(blue.team) ?? 0)
		)
			await page
				.locator("header")
				.filter({
					has: page.getByRole("group", { name: "Marcador de la serie" }),
				})
				.screenshot({ path: test.info().outputPath(`red-leads-${game}.png`) });
		if (wins.get(winner) === 2) break;
		await button(page, "Siguiente mapa").click();
	}
	// The seed makes the cases this bug hid: a map won on red, and sides that swap.
	expect(sidesWon).toContain("red");
	expect(new Set(blueTeams).size).toBe(2);
});
