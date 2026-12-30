import type { ElectronApplication, Page } from "@playwright/test";
import type { CoreBridge } from "../src/main/core-bridge";
import { expect, test } from "./fixtures";
import {
	makeDraftMoves,
	recordCore,
	seedNextSeries,
	sideChoices,
	viewAt,
} from "./quick-draft-flow";
import { expectSideCentred } from "./side-centred";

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

/** The header score's lanes: the user's team on the left in every map (#1499). */
const lanes = (page: Page) => {
	const lane = page
		.getByRole("group", { name: "Marcador de la serie" })
		.locator("[data-wins]");
	return { left: lane.nth(0), right: lane.nth(1) } as const;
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
	const core = await recordCore(electronApp);
	await seedNextSeries(electronApp, 201);
	await userTeamSecond(electronApp);
	await button(page, "Draft rápido").click();
	await expect(heading(page, "Configurar serie")).toBeVisible();
	await page.getByRole("radio", { name: "Bo3" }).check({ force: true });
	const mine = (
		(await page.getByRole("combobox", { name: "Mi equipo" }).textContent()) ??
		""
	).trim();
	// The user's side turn comes from the core, which may be slow.
	const started = await core.mark();
	await button(page, "Empezar serie").click();
	await core.served(started, viewAt(["side"], true));

	const wins = new Map<string, number>();
	const sidesWon: string[] = [];
	const blueTeams: string[] = [];
	for (let game = 1; game <= 3; game++) {
		await expect(heading(page, "Lado y orden")).toBeVisible();
		// Take the other side than the last map's whenever the user picks a side.
		const radios = sideChoices(page);
		await expect(radios.first()).toBeVisible();
		const previous = blueTeams.at(-1);
		const side = page.getByRole("radio", {
			name: previous === mine ? "Lado rojo" : "Lado azul",
		});
		if ((await side.count()) > 0) await side.check({ force: true });
		else await radios.last().check({ force: true });
		const from = await core.mark();
		await button(page, "Confirmar decisión").click();
		const toDraft = button(page, "Ir al draft");
		await expect(toDraft).toBeVisible();
		// Both decisions taken, with the coach's reason.
		await expectSideCentred(page, `after the choices, map ${game}`);
		await toDraft.click();
		await expect(heading(page, "Draft")).toBeVisible();
		await makeDraftMoves(page, undefined, { core, from });
		await expect(heading(page, "Roles")).toBeVisible();
		await button(page, "Confirmar reparto").click();
		await expect(heading(page, "Plan de partida")).toBeVisible();
		const played = await core.mark();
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
		const score = page.getByRole("group", { name: "Marcador de la serie" });
		await expect(lane.left).toHaveAttribute("data-wins", mine);
		const theirs = (await lane.right.getAttribute("data-wins")) ?? "";
		// The side of the map is the colour of the user's team's name.
		const mineClass =
			(await score
				.getByText(mine, { exact: true })
				.first()
				.getAttribute("class")) ?? "";
		const mineSide = /\btext-side-blue\b/.test(mineClass) ? "blue" : "red";
		const team =
			mineSide === "blue"
				? { blue: mine, red: theirs }
				: { blue: theirs, red: mine };
		blueTeams.push(team.blue);
		sidesWon.push(winner === team.blue ? "blue" : "red");
		await expect(
			score.getByRole("img", {
				name: `Serie: ${mine} ${wins.get(mine) ?? 0} a ${wins.get(theirs) ?? 0} ${theirs}, al mejor de 3`,
				exact: true,
			}),
		).toBeVisible();
		// Each lane shows its own team's wins, in that team's side colour.
		for (const side of ["blue", "red"] as const) {
			const won = (team[side] === mine ? lane.left : lane.right).locator(
				"[data-won]",
			);
			await expect(won).toHaveCount(wins.get(team[side]) ?? 0);
			for (const segment of await won.all())
				await expect(segment).toHaveClass(new RegExp(`\\bbg-side-${side}\\b`));
		}
		if (wins.get(winner) === 2) break;
		await button(page, "Siguiente mapa").click();
		// The core may have shown the user's side turn while this map ended.
		await core.served(played, viewAt(["side"], true));
	}
	// The seed makes the cases this bug hid: a map won on red, and sides that swap.
	expect(sidesWon).toContain("red");
	expect(new Set(blueTeams).size).toBe(2);
});
