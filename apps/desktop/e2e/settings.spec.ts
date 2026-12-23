import type { ElectronApplication, Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { expect, launchApp, test } from "./fixtures";

test("T9: opens a new window while the previous process is still quitting", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const options = { profileDir: testInfo.outputPath("profile"), systemLocale };
	const first = await launchApp({ playwright }, options);
	try {
		await first.firstWindow();
		// The app holds its first quit while its core closes, then quits again
		// (plan 28). Holding every quit, not just the first, keeps this process
		// alive and still quitting until the test lets it go (#963); holding
		// only the first lets it exit at any moment while the test polls it.
		await first.evaluate(({ app, BrowserWindow }) => {
			app.on("before-quit", (event) => {
				if (!Reflect.get(globalThis, "allowQuit")) event.preventDefault();
			});
			BrowserWindow.getAllWindows()[0]?.close();
		});
		await expect
			.poll(() =>
				first.evaluate(
					({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
				),
			)
			.toBe(0);
		const second = await launchApp({ playwright }, options);
		try {
			const page = await second.firstWindow({ timeout: 5_000 });
			await expect(page.locator("html")).toHaveAttribute("lang", "en");
		} finally {
			await second.close();
		}
	} finally {
		await first.evaluate(() => Reflect.set(globalThis, "allowQuit", true));
		await first.close();
	}
});

test("T9: the language choice survives a relaunch and beats the system locale", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");

	const first = await launchApp({ playwright }, { profileDir, systemLocale });
	try {
		const page = await first.firstWindow();
		await expect(page.locator("html")).toHaveAttribute("lang", "en");
		await page
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Settings" })
			.click();
		const language = page.getByRole("combobox", { name: "Language" });
		await language.press("Enter");
		await expect(page.getByRole("option", { name: "English" })).toBeFocused();
		await page.keyboard.press("ArrowUp");
		const spanish = page.getByRole("option", { name: "Español" });
		await expect(spanish).toBeFocused();
		await expect(spanish).toHaveCSS("outline-style", "solid");
		await expect(spanish).toHaveCSS("outline-color", "rgb(168, 222, 255)");
		await expect
			.poll(() =>
				spanish.evaluate((option) =>
					Number.parseFloat(getComputedStyle(option).outlineWidth),
				),
			)
			.toBeGreaterThanOrEqual(1);
		await page.keyboard.press("Enter");
		await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ajustes");
		await expect(page.locator("html")).toHaveAttribute("lang", "es");
	} finally {
		await first.close();
	}

	// Same profile, English system: the stored choice must win.
	const second = await launchApp({ playwright }, { profileDir, systemLocale });
	try {
		const page = await second.firstWindow();
		await expect(page.locator("html")).toHaveAttribute("lang", "es");
		await expect(
			page
				.getByRole("navigation", { name: "Menú principal" })
				.getByRole("button", { name: "Draft rápido" }),
		).toBeVisible();
	} finally {
		await second.close();
	}
});

test("G7: money in euros survives a relaunch and a reset gives dollars again", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const options = {
		profileDir: testInfo.outputPath("profile"),
		systemLocale,
		env: { RIFT_E2E_CORE: "1" },
	};
	const careerTile = (page: Page) =>
		page
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("region", { name: "Career" });
	const resume = async (app: ElectronApplication, page: Page) => {
		await enterCareer(app, () =>
			careerTile(page).getByRole("button", { name: "Continue" }).click(),
		);
	};
	/** Opens the board meeting from Home, reads the wage cap and closes it. */
	const wageCap = async (page: Page) => {
		await page
			.getByRole("main")
			.getByRole("button", { name: "Board meeting" })
			.click();
		const meeting = page.getByRole("dialog", { name: "Board meeting" });
		const shown = await meeting
			.getByRole("group", { name: "Wage cap" })
			.locator("b")
			.innerText();
		await meeting.getByRole("button", { name: "Close" }).click();
		return shown;
	};
	const amount = (shown: string) => Number(shown.replace(/\D/g, ""));
	const settings = (page: Page) =>
		page
			.getByRole("complementary", { name: "Sidebar" })
			.getByRole("button", { name: "Settings" })
			.click();

	let dollars: string;
	let euros: string;
	const first = await launchApp({ playwright }, options);
	try {
		const page = await first.firstWindow();
		await careerTile(page).getByRole("button", { name: "New" }).click();
		await page.getByRole("button", { name: "Next" }).click();
		await page.getByRole("textbox", { name: "Name" }).fill("Euros");
		await enterCareer(first, () =>
			page.getByRole("button", { name: "Start" }).click(),
		);
		dollars = await wageCap(page);
		expect(dollars).toMatch(/^\$[\d,]+$/);

		await settings(page);
		await page
			.getByRole("radiogroup", { name: "Currency" })
			.getByText("Euros (€)", { exact: true })
			.click();
		await page.getByRole("button", { name: "Back" }).click();
		euros = await wageCap(page);
		expect(euros).toMatch(/^€[\d,]+$/);
		expect(amount(euros)).toBe(Math.round(amount(dollars) / 1.13));
	} finally {
		await first.close();
	}

	const second = await launchApp({ playwright }, options);
	try {
		const page = await second.firstWindow();
		await resume(second, page);
		expect(await wageCap(page)).toBe(euros);

		await settings(page);
		await page.getByRole("tab", { name: "Data" }).click();
		await page.getByRole("button", { name: "Reset settings" }).click();
		await page
			.getByRole("alertdialog")
			.getByRole("button", { name: "Reset", exact: true })
			.click();
		// Main reloads the page, which starts again at the menu.
		await expect(careerTile(page)).toBeVisible();
		await resume(second, page);
		expect(await wageCap(page)).toBe(dollars);
	} finally {
		await second.close();
	}
});

test("U3: Settings shows the content cache as not downloaded when offline", async ({
	appWindow,
}) => {
	await appWindow
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("button", { name: "Settings" })
		.click();
	await appWindow.getByRole("tab", { name: "Data" }).click();
	const content = appWindow.getByRole("region", { name: "Content" });
	await expect(content.getByText(/^Not downloaded\./)).toBeVisible();
	await expect(content.getByRole("progressbar")).toHaveCount(0);
	await expect(content.getByRole("button", { name: "Download" })).toBeEnabled();
});

const TABS = {
	en: [
		"General",
		"Display",
		"Sound",
		"Match",
		"Accessibility",
		"Data",
		"Shortcuts",
		"Credits",
	],
	es: [
		"General",
		"Pantalla",
		"Sonido",
		"Partida",
		"Accesibilidad",
		"Datos",
		"Atajos",
		"Créditos",
	],
};

test("P6: the arrow keys walk the Settings tabs at 1280x720 without page scroll", async ({
	appWindow,
}) => {
	await appWindow.setViewportSize({ width: 1280, height: 720 });
	await appWindow
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("button", { name: "Settings" })
		.click();
	const main = appWindow.getByRole("main");
	const fits = () =>
		main.evaluate(
			(el) =>
				el.scrollWidth === el.clientWidth &&
				el.scrollHeight === el.clientHeight &&
				document.documentElement.scrollHeight ===
					document.documentElement.clientHeight,
		);

	for (const locale of ["en", "es"] as const) {
		const tabs = TABS[locale];
		const first = tabs[0] as string;
		if (locale === "es") {
			await appWindow.getByRole("tab", { name: "General" }).click();
			await appWindow.getByRole("combobox", { name: "Language" }).click();
			await appWindow.getByRole("option", { name: "Español" }).click();
			await expect(appWindow.getByRole("heading", { level: 1 })).toHaveText(
				"Ajustes",
			);
		}
		const list = appWindow.getByRole("tablist");
		await expect(list.getByRole("tab")).toHaveText(tabs);
		await list.getByRole("tab", { name: first }).focus();
		for (const [index, name] of tabs.entries()) {
			if (index > 0) await appWindow.keyboard.press("ArrowRight");
			const tab = list.getByRole("tab", { name });
			await expect(tab).toBeFocused();
			await expect(tab).toHaveAttribute("aria-selected", "true");
			await expect(appWindow.getByRole("tabpanel")).toBeVisible();
			expect(await fits(), `${locale} ${name}`).toBe(true);
			const box = await appWindow.getByRole("tabpanel").boundingBox();
			expect(
				box && box.y + box.height,
				`${locale} ${name}`,
			).toBeLessThanOrEqual(720);
		}
		// The last tab loops back to the first.
		await appWindow.keyboard.press("ArrowRight");
		await expect(list.getByRole("tab", { name: first })).toBeFocused();
	}
});
