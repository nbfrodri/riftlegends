import { createHash } from "node:crypto";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { enterCareer } from "./career-entry-flow";
import { expect, launchApp, test } from "./fixtures";
import { installTestCache } from "./test-cache";

// TEMPORARY, never merged (#1935): captures of the three staff proposals with
// the real content and the images already downloaded on this machine.

const shots = process.env.RIFT_STAFF_SHOTS;
/** Only the roster, with the code from before the fix. */
const before = process.env.RIFT_STAFF_BEFORE === "1";
const cases = [
	{ id: "completo", team: "Bilibili Gaming", full: true },
	{ id: "pocos", team: "Karmine Corp", full: false },
	{ id: "sin-puesto", team: "Cloud9", full: false },
	{ id: "tres", team: "T1", full: false },
];
const sizes = [
	[1280, 720],
	[1920, 1080],
] as const;

/** The test cache with this machine's crests, photos and position icons. */
async function installRealImages(profile: string) {
	await installTestCache(profile);
	const real = join(homedir(), ".config/@rift-legends/desktop/assets");
	const target = join(profile, "assets");
	for (const folder of ["logos", "leagues", "photos"])
		cpSync(join(real, folder), join(target, folder), { recursive: true });
	const version = join(target, "cdragon/16.23");
	const manifest = JSON.parse(
		readFileSync(join(version, "manifest.json"), "utf8"),
	);
	for (const role of ["top", "jungle", "mid", "bot", "support"]) {
		const path = `roles/${role}.png`;
		const bytes = readFileSync(join(real, "cdragon/16.23", path));
		writeFileSync(join(version, path), bytes);
		manifest.files[path] = {
			size: bytes.length,
			sha256: createHash("sha256").update(bytes).digest("hex"),
		};
	}
	writeFileSync(join(version, "manifest.json"), JSON.stringify(manifest));
}

test("captures the staff proposals", async ({ playwright }, testInfo) => {
	test.skip(!shots, "RIFT_STAFF_SHOTS sets where the captures go");
	test.setTimeout(400_000);
	const profileDir = testInfo.outputPath("profile");
	await installRealImages(profileDir);
	for (const lang of ["es", "en"] as const) {
		const es = lang === "es";
		const app = await launchApp(
			{ playwright },
			{
				profileDir,
				systemLocale: es ? "es-ES" : "en-US",
				env: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
			},
		);
		try {
			const page = await app.firstWindow();
			const button = (name: string) =>
				page.getByRole("button", { name, exact: true });
			const shot = async (name: string) => {
				await page.mouse.move(0, 0);
				await page.evaluate(() => document.fonts.ready);
				await page.screenshot({
					path: `${shots}/${name}${es ? "" : "-en"}.png`,
				});
			};
			const set = (values: Record<string, string>) =>
				page.evaluate((entries) => {
					for (const [key, value] of Object.entries(entries))
						localStorage.setItem(`riftlegends.${key}`, value);
				}, values);
			await page.setViewportSize({ width: 1280, height: 720 });
			await button(es ? "Continuar" : "Continue").click({ timeout: 60_000 });
			const career = page.getByRole("region", {
				name: es ? "Carrera" : "Career",
			});
			await expect(career).toBeVisible();
			await career.getByRole("button", { name: es ? "Nueva" : "New" }).click();
			await button(es ? "Siguiente" : "Next").click();
			await enterCareer(app, () => button(es ? "Empezar" : "Start").click());
			await expect(
				page.getByRole("heading", { level: 1, name: es ? "Inicio" : "Home" }),
			).toBeFocused();
			for (const { id, team, full } of cases) {
				if (!es && id !== "completo" && id !== "pocos") continue;
				await page.setViewportSize({ width: 1280, height: 720 });
				await button("Ranking").click();
				const row = page
					.getByRole("table")
					.locator(`tr[data-row-id="${team}"]`);
				await page.getByRole("table").hover();
				// The table is virtualised: the row exists once it is near.
				await expect
					.poll(async () => {
						if (await row.count()) return true;
						await page.mouse.wheel(0, 300);
						return false;
					})
					.toBe(true);
				await row.click();
				const view = (name: string) =>
					page.getByRole("radio", { name }).check({ force: true });
				if (id === "completo")
					for (const [width, height] of sizes) {
						await page.setViewportSize({ width, height });
						await shot(`plantilla-${before ? "antes-" : ""}${width}x${height}`);
					}
				if (before) return;
				for (const proposal of ["a", "b", "c"]) {
					await view(es ? "Plantilla" : "Roster");
					await set({ staffProposal: proposal, staffFull: full ? team : "" });
					await view("Staff");
					for (const [width, height] of sizes) {
						if (!es && width > 1280) continue;
						await page.setViewportSize({ width, height });
						await shot(`${proposal}-${id}-${width}x${height}`);
						const wide = await page
							.getByRole("main")
							.evaluate((main) =>
								[main, ...main.querySelectorAll("*")]
									.filter(
										(el) =>
											el.scrollWidth > el.clientWidth + 1 &&
											/auto|scroll/.test(getComputedStyle(el).overflowX),
									)
									.map((el) => el.className),
							);
						const tall = await page
							.getByRole("main")
							.evaluate((main) =>
								[main, ...main.querySelectorAll("*")]
									.filter(
										(el) =>
											el.scrollHeight > el.clientHeight + 1 &&
											/auto|scroll/.test(getComputedStyle(el).overflowY),
									)
									.map((el) => `${el.scrollHeight - el.clientHeight}px`),
							);
						console.log(lang, proposal, id, width, "wide", wide, "tall", tall);
					}
				}
			}
			if (!es) continue;
			for (const proposal of ["a", "b", "c"]) {
				await page.setViewportSize({ width: 1280, height: 720 });
				await button("Inicio").click();
				await set({ staffProposal: proposal, staffFull: "" });
				await button("Base de datos").click();
				await page
					.getByRole("radio", { name: "Equipos" })
					.check({ force: true });
				await shot(`${proposal}-base-de-datos-1280x720`);
				for (const [id, team] of [
					["cuatro", "Bilibili Gaming"],
					["dos", "Karmine Corp"],
				] as const) {
					const card = page.getByRole("listitem", { name: team, exact: true });
					await card.scrollIntoViewIfNeeded();
					await card.screenshot({
						path: `${shots}/${proposal}-tarjeta-${id}.png`,
					});
				}
			}
		} finally {
			await app.close();
		}
	}
});
