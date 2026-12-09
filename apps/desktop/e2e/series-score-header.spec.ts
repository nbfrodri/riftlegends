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

/** The header score's lanes: on a map's result, that map's blue on the left. */
const lanes = (page: Page) => {
	const lane = page
		.getByRole("group", { name: "Marcador de la serie" })
		.locator("[data-wins]");
	return { blue: lane.nth(0), red: lane.nth(1) } as const;
};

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
		const lane = lanes(page);
		const team = {
			blue: (await lane.blue.getAttribute("data-wins")) ?? "",
			red: (await lane.red.getAttribute("data-wins")) ?? "",
		};
		blueTeams.push(team.blue);
		sidesWon.push(winner === team.blue ? "blue" : "red");
		await expect(
			page
				.getByRole("group", { name: "Marcador de la serie" })
				.getByRole("img", {
					name: `Serie: ${team.blue} ${wins.get(team.blue) ?? 0}, ${team.red} ${wins.get(team.red) ?? 0}, al mejor de 3`,
					exact: true,
				}),
		).toBeVisible();
		// Each lane shows its own team's wins, in that team's side colour.
		for (const side of ["blue", "red"] as const) {
			const won = lane[side].locator("[data-won]");
			await expect(won).toHaveCount(wins.get(team[side]) ?? 0);
			for (const segment of await won.all())
				await expect(segment).toHaveClass(new RegExp(`\\bbg-side-${side}\\b`));
		}
		if (wins.get(winner) === 2) break;
		await button(page, "Siguiente mapa").click();
	}
	// The seed makes the cases this bug hid: a map won on red, and sides that swap.
	expect(sidesWon).toContain("red");
	expect(new Set(blueTeams).size).toBe(2);
});
