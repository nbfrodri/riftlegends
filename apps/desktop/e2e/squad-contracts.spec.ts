import { expect, test } from "./fixtures";
import { FITS, measureCard } from "./player-card-fit";
import { seedSquad } from "./squad-seed";
import { editedCareer, windowScroll } from "./team-staff-flow";

// Plan 15, A1 and A2 (#1890): the contracts of a squad of twelve fit from the
// smallest window up, over the cap too, and work from the keyboard.

const TEAM = "PaiN Gaming";
const words = {
	"es-ES": {
		currency: "usd",
		squad: "Plantilla",
		contracts: "Contratos",
		over: "por encima del tope de sueldos",
		renew: /^Renovar a /,
	},
	"en-US": {
		currency: "eur",
		squad: "Roster",
		contracts: "Contracts",
		over: "over the wage cap",
		renew: /^Renew /,
	},
} as const;

for (const [systemLocale, text] of Object.entries(words))
	test(`the contracts of twelve players in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await editedCareer(
			playwright,
			{
				profileDir: testInfo.outputPath("profile"),
				systemLocale,
				team: TEAM,
				currency: text.currency,
			},
			(file) => seedSquad(file, TEAM, 4),
		);
		try {
			const sidebar = page.getByRole("complementary").first();
			await sidebar
				.getByRole("button", { name: text.squad, exact: true })
				.press("Enter");
			const main = page.getByRole("main");
			await main
				.getByRole("radio", { name: "Equipo" })
				.or(main.getByRole("radio", { name: "Team" }))
				.press("ArrowRight");
			const table = main.getByRole("table", { name: text.contracts });
			const rows = table.getByRole("row");
			await expect(rows).toHaveCount(13);
			await expect(main.getByText(text.over)).toBeVisible();
			for (const [width, height] of [
				[1920, 1080],
				[1280, 720],
			] as const) {
				await page.setViewportSize({ width, height });
				await expect
					.poll(() => measureCard(main), `at ${width}x${height}`)
					.toEqual(FITS);
				await expect(rows.last()).toBeInViewport({ ratio: 1 });
				expect(await windowScroll(page)).toBe(0);
				// Ranges of thousands are the longest, and stay off their drawing.
				const clipped = await table
					.getByRole("img")
					.locator("span")
					.evaluateAll((spans) =>
						spans
							.filter(
								(span) =>
									span.textContent?.includes("–") &&
									span.scrollWidth > span.clientWidth + 1,
							)
							.map((span) => span.textContent),
					);
				expect(clipped).toEqual([]);
			}

			const dialog = page.getByRole("dialog");
			for (const opener of [
				rows.last(),
				rows.last().getByRole("button", { name: text.renew }),
			]) {
				await opener.press("Enter");
				await expect(dialog.getByRole("region").first()).toBeVisible();
				await page.keyboard.press("Escape");
				await expect(dialog).toBeHidden();
				await expect(opener).toBeFocused();
			}
		} finally {
			await app.close();
		}
	});
