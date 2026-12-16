import type { ElectronApplication, Locator, Page } from "@playwright/test";
import type { CoreBridge } from "../src/main/core-bridge";
import { expect } from "./fixtures";

declare const riftCore: CoreBridge;
declare const matchViewServed: Promise<void>;

const escapePattern = (text: string) =>
	text.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");

type QuickDraftScreen =
	| "setup"
	| "side-choice"
	| "side-locked"
	| "draft"
	| "roles"
	| "game-plan"
	| "match"
	| "game-result"
	| "series-result";

/** Pin only the series root seed. Both choices still go through the real core. */
export async function seedNextSeries(app: ElectronApplication, seed: number) {
	await app.evaluate((_, seed) => {
		const { send } = riftCore;
		riftCore.send = (body) => {
			const command = JSON.parse(body);
			if (command.kind !== "series.start") return send(body);
			riftCore.send = send;
			command.payload.seed = seed;
			return send(JSON.stringify(command));
		};
	}, seed);
}

/**
 * Arms a watch on the next `match.view` answer, the data the match screen
 * waits for after «Jugar» (#1630). Await the returned function after the
 * click: it settles once the core has simulated and served the game, so the
 * heading check afterwards only waits for the paint, not for the core, which
 * is slower on a loaded Windows runner.
 */
async function watchMatchView(app: ElectronApplication) {
	await app.evaluate(() => {
		const { query } = riftCore;
		const served = new Promise<void>((resolve) => {
			riftCore.query = async (body) => {
				const result = await query(body);
				if (JSON.parse(body).kind === "match.view") {
					riftCore.query = query;
					resolve();
				}
				return result;
			};
		});
		Object.assign(globalThis, { matchViewServed: served });
	});
	return () => app.evaluate(() => matchViewServed);
}

/**
 * The user's options on «Lado y orden». The group is named because the
 * radio groups of the screen before (the setup) are still there for a moment
 * after «Empezar serie»; an unnamed one could check them instead (#1479).
 */
export const sideChoices = (page: Page) =>
	page.getByRole("radiogroup", { name: /^Elección de / }).getByRole("radio");

/** Takes the user's last side option once it is the user's turn to choose. */
export const chooseLastSide = (page: Page) =>
	sideChoices(page).last().check({ force: true });

export const playQuickDraftBo5 = (
	app: ElectronApplication,
	page: Page,
	capture?: (screen: QuickDraftScreen) => Promise<void>,
	inspectChoices?: () => Promise<void>,
	names: readonly [string, string] = ["Forge", "Shoal"],
) => playQuickDraft(app, page, 5, capture, inspectChoices, names);

/** Plays a whole quick-draft series of 1, 3 or 5 maps with the real core. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export async function playQuickDraft(
	app: ElectronApplication,
	page: Page,
	bestOf: 1 | 3 | 5,
	capture?: (screen: QuickDraftScreen) => Promise<void>,
	inspectChoices?: () => Promise<void>,
	[mine, theirs]: readonly [string, string] = ["Forge", "Shoal"],
) {
	const needed = (bestOf + 1) / 2;
	await seedNextSeries(app, 198);

	const heading = (name: string) =>
		page.getByRole("heading", { level: 1, name, exact: true });
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const choices = sideChoices(page);
	const draft = heading("Draft");

	await button("Draft rápido").click();
	await expect(heading("Configurar serie")).toBeVisible();
	await page.getByRole("radio", { name: `Bo${bestOf}` }).check({ force: true });
	// Fearless hard is the default: champions played earlier are locked.
	await expect(
		page.getByRole("radio", { name: "Hard", exact: true }),
	).toBeChecked();
	await capture?.("setup");
	await button("Empezar serie").click();

	const wins: [number, number] = [0, 0];
	const ownPattern = escapePattern(mine);
	const rivalPattern = escapePattern(theirs);
	for (let game = 1; game <= bestOf; game++) {
		await expect(heading("Lado y orden")).toBeVisible();
		await expect(choices.first()).toBeVisible();
		await inspectChoices?.();
		if (game === 1) await capture?.("side-choice");
		if (game === 3) {
			// #434: fearless locks each team's champions, grouped by map.
			const locked = page.getByRole("region", {
				name: "Campeones bloqueados",
			});
			for (const map of [1, 2])
				await expect(
					locked.getByRole("list", { name: `Jugado en el mapa ${map}` }),
				).toHaveCount(2);
			await capture?.("side-locked");
		}
		await chooseLastSide(page);
		await button("Confirmar decisión").click();
		await expect(button("Ir al draft")).toBeVisible();
		const decisions = page
			.getByRole("list", { name: "Decisiones" })
			.getByRole("listitem");
		await expect(decisions).toHaveCount(2);
		await expect(decisions.filter({ hasText: "Pendiente" })).toHaveCount(0);
		await expect(page.getByText(/Motivo del coach/)).toBeVisible();
		await button("Ir al draft").click();

		await expect(draft).toBeVisible();
		await makeDraftMoves(page, game === 1 ? capture : undefined);

		await expect(heading("Roles")).toBeVisible();
		const own = page.getByRole("region", { name: `Quinteto de ${mine}` });
		const rival = page.getByRole("region", { name: `Quinteto de ${theirs}` });
		await expect(rival.getByRole("article")).toHaveCount(5);
		const swaps = own.getByRole("button", { name: /^Intercambiar / });
		await expect(swaps).toHaveCount(5);
		const first = await swaps.first().getAttribute("aria-label");
		await swaps.first().click();
		await expect(own.locator('[data-swap="pending"]')).toHaveCount(1);
		await own.getByRole("article").nth(1).click();
		await expect(swaps.nth(1)).toHaveAttribute("aria-label", first ?? "");
		await expect(
			page.getByRole("status").filter({ hasText: "Intercambiados" }),
		).toBeVisible();
		if (game === 1) await capture?.("roles");
		await button("Confirmar reparto").click();

		await expect(heading("Plan de partida")).toBeVisible();
		if (game === 1) await capture?.("game-plan");
		const matchServed = await watchMatchView(app);
		await button("Jugar").click();

		// The core simulates the game while the loading screen shows (#1630).
		await matchServed();
		await expect(heading("Partida en curso")).toBeVisible();
		await button("Saltar al final").click();
		await expect(button("Ver resultado")).toBeVisible();
		if (game === 1) await capture?.("match");
		await button("Ver resultado").click();

		await expect(heading("Resultado")).toBeVisible();
		const winnerHeading = page.getByRole("heading", {
			level: 2,
			name: new RegExp(`^Victoria de (${ownPattern}|${rivalPattern})$`),
		});
		await expect(winnerHeading).toBeVisible();
		const winner =
			(await winnerHeading.getAttribute("aria-label")) === `Victoria de ${mine}`
				? 0
				: 1;
		wins[winner]++;

		if (wins[winner] === needed) {
			await expect(
				page.getByText("Ganador de la serie", { exact: true }),
			).toBeVisible();
			const score = (text: string) =>
				page
					.getByRole("region", { name: "Ganador de la serie" })
					.getByRole("img", { name: `Serie: ${text}`, exact: true });
			// #1499: the user's team on the left.
			await expect(
				score(
					`${mine} ${wins[0]} a ${wins[1]} ${theirs}, al mejor de ${bestOf}`,
				),
			).toBeAttached();
			const recap = page.getByRole("table", { name: "Recorrido de la serie" });
			await expect(recap.getByRole("row")).toHaveCount(game + 1);
			await expect(
				page.getByRole("region", { name: "MVP de la serie" }),
			).toBeVisible();
			await capture?.("series-result");
			return;
		}

		await expect(
			page.getByText(`Ganador del mapa ${game}`, { exact: true }),
		).toBeVisible();
		if (game === 1) await capture?.("game-result");
		await button("Siguiente mapa").click();
	}
	throw new Error(`The Bo${bestOf} should end once a team wins ${needed}`);
}

export async function makeDraftMoves(
	page: Page,
	capture?: (screen: QuickDraftScreen) => Promise<void>,
) {
	const availableChampion = page
		.getByRole("group", { name: "Campeones", exact: true })
		.getByRole("button", { disabled: false })
		.first();
	const choose = page.getByRole("heading", { name: "Elige un campeón" });
	const confirm = page.getByRole("button", {
		name: /^Confirmar (veto|elección)$/,
	});
	let bans = 0;
	for (let turn = 0; turn < 10; turn++) {
		await waitForOwnTurn(page, choose);
		if ((await confirm.textContent())?.trim() === "Confirmar veto") bans++;
		if (turn === 4) await capture?.("draft");
		await availableChampion.click();
		await confirm.click();
	}
	expect(bans).toBe(5);
}

/**
 * Waits for the user's ban or pick one turn at a time (#1421). Each AI turn
 * pauses on purpose and then waits for the core, so two in a row can outlast
 * one expect timeout on a slow runner; each step here waits for one change.
 */
async function waitForOwnTurn(page: Page, choose: Locator) {
	const label = page.getByText(/^(Veto \d+|Elección [BR]\d+) de /);
	while (!(await choose.isVisible())) {
		const shown = (await label.textContent()) ?? "";
		const next = label.filter({
			hasNotText: new RegExp(`^${escapePattern(shown)}$`),
		});
		// On the user's turn both show: the new label and the heading.
		await expect(choose.or(next).first()).toBeVisible();
	}
}
