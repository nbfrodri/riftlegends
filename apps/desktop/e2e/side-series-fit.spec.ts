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
 * Series seeds, tried until one goes to map 5: which does depends on the
 * simulation's calibration, so no single seed is relied on.
 */
const SEEDS = [5, 7, 42, 1, 2, 3, 4, 6, 8, 9];

/**
 * The most «Lado y orden» can ever have to show, more than a real series
 * gives: Experience and Resilience weighing on both teams.
 */
const everythingWeighs = (app: ElectronApplication) =>
	app.evaluate(() => {
		const { query } = riftCore;
		const player = (handle: string, value: number) => ({
			id: handle,
			handle,
			value,
		});
		const pair = { best: player("Alfa", 78), worst: player("Beta", 41) };
		riftCore.query = async (body) => {
			const result = await query(body);
			if (JSON.parse(body).kind !== "match.preview") return result;
			if (!result.ok || !("view" in result) || !result.view) return result;
			const view = result.view as { teams: object[] };
			return {
				...result,
				view: {
					...view,
					stage: "final",
					teams: view.teams.map((team) => ({
						...team,
						experience: pair,
						resilience: pair,
					})),
				},
			};
		};
	});

/** Plays one Bo5 up to map 5's side choice; false when it ends before. */
async function reachMapFive(
	app: ElectronApplication,
	page: Page,
	core: Awaited<ReturnType<typeof recordCore>>,
	seed: number,
) {
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	await seedNextSeries(app, seed);
	await button("Draft rápido").click();
	await page.getByRole("radio", { name: "Bo5" }).check({ force: true });
	const started = await core.mark();
	await button("Empezar serie").click();
	await core.served(started, viewAt(["side"], true));
	for (let map = 1; map < 5; map++) {
		await sideChoices(page).first().check({ force: true });
		const from = await core.mark();
		await button("Confirmar decisión").click();
		await button("Ir al draft").click();
		await makeDraftMoves(page, undefined, { core, from });
		await button("Confirmar reparto").click();
		const played = await core.mark();
		await button("Jugar").click();
		await button("Saltar al final").click();
		await button("Ver resultado").click();
		await page
			.getByRole("heading", { level: 2, name: /^Victoria de / })
			.waitFor();
		// It names the banner of a decided series; no text says it.
		if (
			await page.getByRole("region", { name: "Ganador de la serie" }).count()
		) {
			await button("Menú principal").click();
			return false;
		}
		await button("Siguiente mapa").click();
		await core.served(played, viewAt(["side"], true));
	}
	return true;
}

test("#2229: map 5 with everything weighing fits «Lado y orden» at 1280x720", async ({
	electronApp,
	appWindow: page,
}) => {
	test.setTimeout(400_000);
	await page.setViewportSize({ width: 1280, height: 720 });
	const core = await recordCore(electronApp);
	await everythingWeighs(electronApp);
	let reached = false;
	for (const seed of SEEDS) {
		reached = await reachMapFive(electronApp, page, core, seed);
		if (reached) break;
	}
	expect(reached, "no seed went to map 5").toBe(true);

	await expect(
		page.getByRole("region", { name: "Serie", exact: true }),
	).toContainText("Resiliencia");
	await expectSideCentred(page, "map 5");
	const scroll = await page.evaluate(() => {
		const main = document.querySelector("main") as HTMLElement;
		return {
			down: main.scrollHeight - main.clientHeight,
			across: document.documentElement.scrollWidth - innerWidth,
		};
	});
	expect(scroll).toEqual({ down: 0, across: 0 });
});
