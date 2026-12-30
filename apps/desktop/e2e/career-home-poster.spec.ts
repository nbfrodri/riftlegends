import type { CareerOverview } from "@rift-legends/contracts";
import players from "../../../packages/core/content/real/players.json";
import type { CoreBridge } from "../src/main/core-bridge";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expect, test } from "./fixtures";

// #2232: the next series on the career's home, the day before it is played.
// Whatever the names, the ten faces measure the same and none of them covers
// the day in the middle.

declare const riftCore: CoreBridge;

/** The five longest handles of the content, which both sides get. */
const LONGEST = players
	.map(({ handle }) => handle)
	.sort((a, b) => b.length - a.length || (a < b ? -1 : 1))
	.slice(0, 5);

for (const { locale, menuName, career, resume, next } of [
	{
		locale: "es-ES",
		menuName: "Menú principal",
		career: "Carrera",
		resume: "Continuar",
		next: "Próxima serie",
	},
	{
		locale: "en-US",
		menuName: "Main menu",
		career: "Career",
		resume: "Continue",
		next: "Next series",
	},
])
	test.describe(locale, () => {
		test.use({ appEnv: { RIFT_E2E_CORE: "1" }, systemLocale: locale });

		test("the faces of the next series leave the day alone, whatever the names", async ({
			appWindow: page,
			electronApp,
		}) => {
			await page.setViewportSize({ width: 1280, height: 720 });
			const menu = page.getByRole("navigation", { name: menuName });
			await expect(menu).toBeVisible();
			const game = await careerSession(electronApp);
			await game.send("career.create", {
				team: "Shifters",
				content: "real",
				seed: 5,
				name: "Poster",
				ironman: false,
			});
			// The eve of a series, when the day is «Mañana».
			for (;;) {
				const home = await game.query<CareerOverview>("career.overview");
				if (home.day === null || !home.next) throw new Error("no next series");
				if (home.next.day - home.day === 1) break;
				const { day } = await game.query<{ day: number | null }>(
					"season.overview",
				);
				const facts = await game.send("season.playDay", { day });
				const pending = facts.find(
					(f) => f.type === "competition.seriesPending",
				);
				if (pending)
					await game.send("season.simulateSeries", { series: pending.series });
			}
			await game.end();
			await electronApp.evaluate((_, handles) => {
				const { query } = riftCore;
				riftCore.query = async (body) => {
					const answer = (await query(body)) as {
						view?: { players?: { handle: string; sub: boolean }[] };
					};
					if ((JSON.parse(body) as { kind: string }).kind === "team.profile")
						for (const [index, player] of (answer.view?.players ?? [])
							.filter(({ sub }) => !sub)
							.entries())
							player.handle = handles[index] ?? player.handle;
					return answer as never;
				};
			}, LONGEST);
			await page.reload();
			await enterCareer(electronApp, () =>
				menu
					.getByRole("region", { name: career })
					.getByRole("button", { name: resume })
					.click(),
			);
			const poster = page.getByRole("region", { name: next, exact: true });
			await expect(poster.getByText(LONGEST[0] ?? "")).toHaveCount(2);
			for (const size of [
				{ width: 1280, height: 720 },
				{ width: 1366, height: 768 },
			]) {
				await page.setViewportSize(size);
				const { faces, names, middle } = await poster.evaluate((section) => {
					const box = (el: Element) => {
						const { left, right, width, height } = el.getBoundingClientRect();
						return { left, right, width, height };
					};
					const [mine, when, rival] = [...section.children].filter(
						(el) => el.tagName === "DIV",
					);
					if (!mine || !when || !rival) throw new Error("no poster");
					const starters = [mine, rival].map((side) => [
						...(side.querySelector("ul[aria-label]")?.children ?? []),
					]);
					// The block and what is drawn past it.
					const drawn = [when, ...when.querySelectorAll("*")].map(box);
					return {
						faces: starters.map((side) =>
							side.map((li) => box(li.children[0] as Element)),
						),
						names: starters.map((side) =>
							side.map((li) => box(li.children[1] as Element)),
						),
						middle: {
							left: Math.min(...drawn.map(({ left }) => left)),
							right: Math.max(...drawn.map(({ right }) => right)),
						},
					};
				});
				const at = `${size.width}px`;
				expect(faces.map(({ length }) => length)).toEqual([5, 5]);
				const [first] = faces.flat();
				for (const { width, height } of faces.flat()) {
					expect(width, at).toBeCloseTo(first?.width ?? 0, 0);
					expect(height, at).toBeCloseTo(first?.height ?? 0, 0);
				}
				for (const [mine, rival] of [faces, names]) {
					for (const { right } of mine ?? [])
						expect(right, at).toBeLessThanOrEqual(middle.left);
					for (const { left } of rival ?? [])
						expect(left, at).toBeGreaterThanOrEqual(middle.right);
				}
			}
		});
	});
