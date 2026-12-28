import { execFileSync } from "node:child_process";
import { access, mkdir, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import {
	chooseLastSide,
	playQuickDraftBo5,
	seedNextSeries,
} from "../quick-draft-flow";
import { onDisplay, VIRTUAL_DISPLAY } from "../virtual-display";

// Captures for the README (#1177), with the real content and the real asset
// download. The PNGs carry Riot assets, so they never go inside the repo.
const tmp = process.env.RIFT_TMP ?? join(homedir(), ".cache", "rift-tmp");
const outDir = process.env.README_SHOTS_DIR ?? join(tmp, "readme-shots");
// The profile keeps the downloaded asset cache between runs.
const profileDir = join(tmp, "readme-profile");

const display = process.env[VIRTUAL_DISPLAY];
const env = Object.fromEntries(
	Object.entries(
		display ? onDisplay(process.env, display) : process.env,
	).filter((entry): entry is [string, string] => entry[1] !== undefined),
);

const size = { width: 1920, height: 1080 };

test("README screenshots with the real content", async ({ playwright }) => {
	await mkdir(outDir, { recursive: true });
	// Every run starts a new career; only the asset cache is reused.
	await rm(join(profileDir, "careers"), { recursive: true, force: true });
	const app = await playwright._electron.launch({
		args: [
			".",
			`--user-data-dir=${profileDir}`,
			"--lang=es-ES",
			...(display ? ["--disable-gpu"] : []),
		],
		chromiumSandbox: true,
		env: { ...env, RIFT_E2E_CORE: "1", RIFT_E2E_AI_PACE: "fast" },
	});
	try {
		const page = await app.firstWindow();
		await page.setViewportSize(size);
		await waitForAssets(page);

		const shot = async (name: string) => {
			await page.evaluate(() => document.fonts.ready);
			await page.evaluate(() =>
				Promise.all(Array.from(document.images, (image) => image.decode())),
			);
			await page.waitForTimeout(1500);
			const path = join(outDir, `${name}.png`);
			await page.screenshot({ path });
			await optimise(path);
		};
		const names = {
			match: "match",
			"game-result": "map",
			"series-result": "series",
		} as const;
		const button = (name: string) =>
			page.getByRole("button", { name, exact: true });
		const menu = page.getByRole("navigation", {
			name: "Menú principal",
			exact: true,
		});

		// The loading screen asks to continue only when something is missing.
		const carryOn = button("Continuar");
		await expect(carryOn.or(menu).first()).toBeVisible({ timeout: 60_000 });
		if (!(await menu.isVisible())) await carryOn.click();
		await expect(menu).toBeVisible({ timeout: 30_000 });

		// The hero: a Bo1 draft up to the user's last pick, left unfinished.
		await seedNextSeries(app, 198);
		await button("Draft rápido").click();
		await button("Empezar serie").click();
		await chooseLastSide(page);
		await button("Confirmar decisión").click();
		await button("Ir al draft").click();
		const pick = page
			.getByRole("group", { name: "Campeones", exact: true })
			.getByRole("button", { disabled: false })
			.first();
		const confirm = page.getByRole("button", {
			name: /^Confirmar (veto|elección)$/,
		});
		for (let turn = 0; turn < 10; turn++) {
			await expect(
				page.getByRole("heading", { name: "Elige un campeón" }),
			).toBeVisible();
			if (turn === 9) {
				await pick.click();
				await shot("hero");
				break;
			}
			await pick.click();
			await confirm.click();
		}
		await button("Menú principal").click();
		await expect(menu).toBeVisible();

		await playQuickDraftBo5(
			app,
			page,
			async (screen) => {
				const name = names[screen as keyof typeof names];
				if (name) await shot(name);
			},
			undefined,
			["Gen.G", "Bilibili Gaming"],
		);

		await button("Menú principal").click();
		await menu
			.getByRole("region", { name: "Carrera" })
			.getByRole("button", { name: "Nueva" })
			.click();
		await button("Siguiente").click();
		await page.getByRole("textbox", { name: "Nombre" }).fill("Gen.G");
		await button("Empezar").click();
		await expect(
			page.getByRole("heading", { name: "Inicio", level: 1 }),
		).toBeVisible({ timeout: 30_000 });
		await expect(
			page
				.getByRole("main")
				.getByRole("region", { name: /^Clasificación/ })
				.getByRole("row")
				.first(),
		).toBeVisible();
		// A few days with the user's series simulated, for results to show.
		const sidebar = page.getByRole("complementary", { name: "Barra lateral" });
		await sidebar.getByRole("button", { name: "Ajustes" }).click();
		await page.getByRole("tab", { name: "Partida" }).click();
		await page
			.getByRole("radiogroup", { name: "Al llegar tu serie" })
			.getByText("Simular", { exact: true })
			.click();
		await button("Volver").click();
		const meeting = page.getByRole("dialog", {
			name: "Reunión con la directiva",
		});
		const latest = page
			.getByRole("main")
			.getByRole("region", { name: /^Últimas series de/ })
			.first()
			.getByRole("button");
		for (let day = 0; day < 20 && (await latest.count()) < 3; day++) {
			if (await meeting.isVisible())
				await meeting.getByRole("button", { name: "Cerrar" }).click();
			const oneDay = sidebar.getByRole("button", { name: "Un día" });
			await oneDay.click();
			await expect(sidebar.getByRole("button", { name: "Parar" })).toHaveCount(
				0,
				{ timeout: 60_000 },
			);
		}
		if (await meeting.isVisible())
			await meeting.getByRole("button", { name: "Cerrar" }).click();
		await expect(latest.first()).toBeVisible();
		await shot("career");

		await button("Base de datos").click();
		await expect(
			page
				.getByRole("table", { name: "Todos los jugadores" })
				.locator("tbody tr")
				.first(),
		).toBeVisible();
		await shot("database");
	} finally {
		await app.close();
	}
});

/** Waits for the runtime download of portraits, logos and photos. */
async function waitForAssets(page: Page) {
	await expect
		.poll(
			() =>
				page.evaluate(async () =>
					(
						window as unknown as {
							riftlegends: { assets: { status(): Promise<{ state: string }> } };
						}
					).riftlegends.assets
						.status()
						.then((status) => status.state),
				),
			{ timeout: 300_000, intervals: [2_000] },
		)
		.toBe("ready");
	// Crests and photos never hold the app back: each list is written at the end.
	for (const kind of ["logos", "leagues", "photos"])
		await expect(async () => {
			await access(join(profileDir, "assets", kind, "manifest.json"));
		}).toPass({ timeout: 300_000, intervals: [2_000] });
}

const maxBytes = 400_000;

/** Quantises the PNG (ImageMagick) until it weighs under 400 KB. */
async function optimise(path: string) {
	for (const colors of [192, 128, 96, 64]) {
		execFileSync("magick", [
			path,
			"-dither",
			"None",
			"-colors",
			String(colors),
			"-define",
			"png:compression-level=9",
			`PNG8:${path}`,
		]);
		if ((await stat(path)).size <= maxBytes) return;
	}
	throw new Error(`${path} stays over ${maxBytes} bytes`);
}
