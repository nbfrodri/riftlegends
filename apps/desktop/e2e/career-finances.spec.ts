import type { ElectronApplication, Locator } from "@playwright/test";
import type { CareerClubFans, CareerFinances } from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";
import { careerWithStaff, misfits, windowScroll } from "./team-staff-flow";

declare const riftCore: { query(body: string): Promise<unknown> };

/**
 * Main answers the money of a season with every band of the flow at once, and
 * the fans of a club with every reason they can have.
 */
const withEveryBand = (app: ElectronApplication) =>
	app.evaluate(() => {
		const query = riftCore.query.bind(riftCore);
		riftCore.query = async (body) => {
			const { kind } = JSON.parse(body);
			if (kind === "career.clubFans") {
				const { view, ...answer } = (await query(body)) as {
					view: CareerClubFans;
				};
				const reason = (
					key: "result" | "titles" | "squad" | "rivals",
					amount: number,
					weight: 1 | 3,
				) => ({ key, amount, weight });
				const main = reason("result", -390_000, 3);
				const moved: CareerClubFans["moved"] = {
					previousPlace: view.place + 1,
					trend: "falls",
					change: { fans: -358_000, sponsorship: -700_000 },
					reasons: [
						main,
						reason("squad", -80_000, 1),
						reason("rivals", -50_000, 1),
						reason("titles", 40_000, 1),
					],
					main,
					placement: 10,
					titles: ["worlds", "msi"],
					lostFinals: ["first-stand"],
					rivals: [],
					squad: [],
					asked: null,
				};
				return { ...answer, view: { ...view, moved } };
			}
			const answer = (await query(body)) as { view: CareerFinances };
			if (kind !== "career.finances") return answer;
			const { view } = answer;
			const money: Partial<CareerFinances> = {
				income: {
					value: 9_400_000,
					parts: {
						fans: 4_600_000,
						sponsorship: 3_900_000,
						distribution: 700_000,
						prizes: 200_000,
					},
				},
				transferBudget: {
					value: 1_120_000,
					parts: {
						base: 1_880_000,
						objectives: -940_000,
						carryover: 90_000,
						granted: 90_000,
					},
				},
				wages: {
					value: 8_300_000,
					parts: { players: 8_200_000, staff: 100_000 },
				},
				moved: {
					sale: 60_000,
					transfer: 900_000,
					buyout: 90_000,
					release: 40_000,
				},
				reserved: { transfers: 80_000, wages: 90_000 },
				left: { transfers: 70_000, wages: 1_700_000 },
				leagueCap: { value: 8_500_000, estimated: true, left: 110_000 },
				wageLimit: { by: "league", cap: 8_500_000, left: 110_000 },
			};
			return { ...answer, view: { ...view, ...money } };
		};
	});

// Plan 30, U5 (#1622): Finances with the longest names and every post of the
// staff covered. Nothing scrolls, no text of the flow is cut or touches another
// and each title stays over its column, with the sidebar folded too.

/** The figures of a list that overlap the next one or leave the window. */
const touching = (list: Locator) =>
	list.getByRole("img").evaluateAll((all) => {
		const boxes = all.map((el) => ({
			name: el.getAttribute("aria-label"),
			box: el.getBoundingClientRect(),
		}));
		return boxes
			.filter(
				({ box }, i) =>
					box.right > innerWidth ||
					box.top + 1 < (boxes[i - 1]?.box.bottom ?? 0),
			)
			.map(({ name }) => name);
	});

/**
 * How far the title of a list is from the left of its column, in px. Both are
 * read at once: the sidebar may still be folding.
 */
const offset = (list: Locator) =>
	list.evaluate((el) => {
		const title = document.getElementById(
			el.getAttribute("aria-labelledby") ?? "",
		);
		const first = el.querySelector('[role="img"]');
		return title && first
			? Math.abs(
					title.getBoundingClientRect().left -
						first.getBoundingClientRect().left,
				)
			: Number.NaN;
	});

for (const {
	systemLocale,
	finances,
	contracts,
	fans,
	yourFans,
	collapse,
	expand,
	menu,
	career,
	next,
	panels,
	steps,
} of [
	{
		systemLocale: "es-ES",
		finances: "Finanzas",
		contracts: "Contratos",
		fans: "Afición",
		yourFans: "Tu afición",
		collapse: "Contraer",
		expand: "Expandir",
		menu: "Menú principal",
		career: "Carrera",
		next: "Continuar",
		panels: ["Presupuesto de fichajes", "Sueldos", "El dinero de la temporada"],
		steps: ["Entra este año", "Se reparte", "A dónde va"],
	},
	{
		systemLocale: "en-US",
		finances: "Finances",
		contracts: "Contracts",
		fans: "Fans",
		yourFans: "Your fans",
		collapse: "Collapse",
		expand: "Expand",
		menu: "Main menu",
		career: "Career",
		next: "Continue",
		panels: ["Transfer budget", "Wages", "The season's money"],
		steps: ["Coming in this year", "Shared out", "Where it goes"],
	},
])
	test(`Finances and the sidebar fit from 1280x720 up in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await careerWithStaff(playwright, {
			profileDir: testInfo.outputPath("profile"),
			systemLocale,
			full: "Gen.G",
			none: "Dplus Kia",
			keep: [],
		});
		try {
			const sidebar = page.getByRole("complementary");
			await sidebar.getByRole("button", { name: finances }).click();
			const main = page.getByRole("main");
			const strip = main.getByRole("region", { name: contracts });
			await expect(strip).toBeVisible();
			// The longest name of the six leagues: cut in its tile, whole when read.
			await expect(
				strip.getByRole("img", { name: /^Baguette Coach/ }),
			).toBeAttached();
			const fits = async (size: string) => {
				// The flow is laid out again after each change of size.
				for (const title of steps) {
					const list = main.getByRole("list", { name: title });
					await expect
						.poll(() => touching(list), `${title} at ${size}`)
						.toEqual([]);
					await expect
						.poll(() => offset(list), `${title} at ${size}`)
						.toBeLessThanOrEqual(1);
				}
				for (const name of panels)
					await expect
						.poll(
							() => misfits(main.getByRole("region", { name, exact: true })),
							`${name} at ${size}`,
						)
						.toEqual([]);
				await expect.poll(() => windowScroll(page), size).toBe(0);
			};
			for (const [width, height] of [
				[1280, 720],
				[1366, 768],
				[1920, 1080],
			] as const) {
				await page.setViewportSize({ width, height });
				await fits(`${width}x${height}`);
				expect(await misfits(sidebar), `sidebar at ${width}`).toEqual([]);
			}
			await sidebar.getByRole("button", { name: collapse }).click();
			await page.setViewportSize({ width: 1280, height: 720 });
			await fits("1280x720, folded");
			await sidebar.getByRole("button", { name: expand }).click();
			// A new session reads the money again, now with six sources and seven uses.
			await withEveryBand(app);
			await page.getByRole("button", { name: menu }).click();
			await enterCareer(app, () =>
				page
					.getByRole("region", { name: career })
					.getByRole("button", { name: next })
					.click(),
			);
			await sidebar.getByRole("button", { name: finances }).click();
			const bands = steps.map((name) =>
				main.getByRole("list", { name }).getByRole("img"),
			);
			for (const [i, count] of [6, 3, 7].entries())
				await expect(bands[i] as Locator).toHaveCount(count);
			await fits("1280x720, every band");
			// The stand of the fans with four reasons (plan 30, U2; #2018).
			await main.locator("label", { hasText: fans }).click();
			const reasons = main.getByRole("list", { name: yourFans });
			await expect(reasons.getByRole("listitem")).toHaveCount(5);
			for (const [width, height] of [
				[1280, 720],
				[1920, 1080],
			] as const) {
				await page.setViewportSize({ width, height });
				await expect(page.getByTestId("stand")).toBeInViewport({ ratio: 1 });
				await expect(reasons).toBeInViewport({ ratio: 1 });
				await expect
					.poll(() => misfits(reasons), `fans at ${width}`)
					.toEqual([]);
				await expect.poll(() => windowScroll(page), `fans at ${width}`).toBe(0);
			}
		} finally {
			await app.close();
		}
	});
