import type { DraftView } from "@rift-legends/contracts";
import type { CoreBridge } from "../src/main/core-bridge";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { barFits, layout, sizes } from "./draft-layout";
import { expect, test } from "./fixtures";

declare const riftCore: CoreBridge;

// The career's sidebar, opened by hand, leaves the draft its narrowest footer: the title shares
// the row with Confirm and must read whole beside it (#1626).

const team = "forge";
const texts = {
	"es-ES": {
		career: "Carrera",
		resume: "Continuar",
		expand: "Expandir",
		pool: "Campeones",
		choose: "Elige un campeón",
	},
	"en-US": {
		career: "Career",
		resume: "Continue",
		expand: "Expand",
		pool: "Champions",
		choose: "Choose a champion",
	},
};

for (const locale of ["es-ES", "en-US"] as const)
	test.describe(locale, () => {
		test.use({ systemLocale: locale, appEnv: { RIFT_E2E_CORE: "1" } });

		for (const action of ["ban", "pick"] as const)
			test(`the footer's title is whole in a ${action}, with and without a champion`, async ({
				appWindow: page,
				electronApp,
			}) => {
				const text = texts[locale];
				const resume = page
					.getByRole("region", { name: text.career })
					.getByRole("button", { name: text.resume });
				await expect(
					page.getByRole("region", { name: text.career }),
				).toBeVisible();
				const game = await careerSession(electronApp);
				await game.send("career.create", {
					team,
					content: "fictional",
					seed: 5,
					name: "Draft",
					ironman: false,
				});
				let series: string | undefined;
				while (!series) {
					const { day } = await game.query<{ day: number }>("season.overview");
					const facts = await game.send("season.playDay", { day });
					series = facts.find(
						(fact) => fact.type === "competition.seriesPending",
					)?.series;
				}
				await game.send("season.playSeries", { series });
				for (;;) {
					const { turn } = await game.query<DraftView>("draft.view");
					if (!turn) throw new Error("no draft");
					const mine = turn.team === team;
					if (mine && turn.action === action) break;
					await game.send("draft.ai", mine ? { coach: true } : {});
				}
				await game.end();
				await electronApp.evaluate(() => {
					const { query } = riftCore;
					riftCore.query = async (body) => {
						const answer = (await query(body)) as {
							view?: { champions: { name: string }[] };
						};
						const { kind } = JSON.parse(body) as { kind: string };
						// The longest real names.
						const names = ["Nunu & Willump", "Nunu y Willump", "Heimerdinger"];
						if (kind === "series.options")
							answer.view?.champions.forEach((champion, index) => {
								champion.name = names[index % names.length] ?? champion.name;
							});
						return answer as never;
					};
				});
				await page.reload();
				await enterCareer(electronApp, () => resume.click());

				await page.getByRole("button", { name: text.expand }).click();
				const title = page.locator("[data-turn-bar] h2");
				await expect(title).toHaveText(text.choose);
				const boards = new Map<number, Awaited<ReturnType<typeof layout>>>();
				for (const viewport of sizes) {
					await page.setViewportSize(viewport);
					boards.set(viewport.width, await layout(page));
					expect(await barFits(page), `${viewport.width}`).toBe(true);
				}
				const pool = page.getByRole("group", { name: text.pool, exact: true });
				for (const name of [/^Nunu/, /^Heimerdinger$/]) {
					await pool
						.getByRole("button", { name, disabled: false })
						.first()
						.click();
					await expect(title).toHaveText(name);
					for (const viewport of sizes) {
						await page.setViewportSize(viewport);
						expect(await barFits(page), `${viewport.width}`).toBe(true);
						// The bar and the teams stay where they were.
						const { bar, main } = await layout(page);
						const before = boards.get(viewport.width);
						expect({ bar, main }).toEqual({
							bar: before?.bar,
							main: before?.main,
						});
					}
				}
			});
	});
