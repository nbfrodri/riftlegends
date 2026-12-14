import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication, Locator, Page } from "@playwright/test";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { expect, launchApp, test } from "./fixtures";

// Plan 28, E1 and E2 (#812): the career manager end to end, with the real
// core and main's file dialogs stubbed. The career's own «Continuar» arrives
// with its layout (#813 to #817), so the days are played through main's
// bridge, as the renderer will: a session of its own loads the career and
// plays it, the user's series simulated.

type Result = {
	ok: boolean;
	position?: number;
	sessionId?: number;
	facts?: { type: string; series?: string }[];
	view?: { day: number | null };
	error?: { code: string };
};
declare const riftCore: {
	open(module: string): Promise<Result>;
	send(body: string): Promise<Result>;
	query(body: string): Promise<Result>;
};

/** The game date as «Cargar» shows it in English. */
const shown = (iso: string) =>
	new Intl.DateTimeFormat("en-US", {
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	}).format(new Date(iso));

async function launch(
	playwright: Parameters<typeof launchApp>[0]["playwright"],
	profileDir: string,
) {
	const app = await launchApp(
		{ playwright },
		{ profileDir, systemLocale: "en-US", env: { RIFT_E2E_CORE: "1" } },
	);
	const page = await app.firstWindow();
	await page.setViewportSize({ width: 1280, height: 720 });
	return { app, page };
}

/** The saved careers, as the renderer lists them. */
async function careers(page: Page) {
	const listed = await page.evaluate(() => window.riftlegends.careers.list());
	if (!listed.ok) throw new Error(JSON.stringify(listed));
	return listed.careers.flatMap((career) =>
		career.status === "damaged" ? [] : [career],
	);
}

/** The saved career called `name`. */
async function careerNamed(page: Page, name: string) {
	const career = (await careers(page)).find((entry) => entry.name === name);
	if (!career) throw new Error(`No career ${name}`);
	return career;
}

/**
 * Loads the career `id` in a session of main's bridge and plays it a day at
 * a time, until `done` says so after a day; by default, a single day.
 */
async function play(
	app: ElectronApplication,
	id: string,
	done = async () => true,
) {
	const opened = await app.evaluate(() => riftCore.open("career"));
	const sessionId = opened.sessionId as number;
	let position = 0;
	const body = (message: object) =>
		JSON.stringify({ v: CONTRACT_VERSION, sessionId, ...message });
	const send = async (kind: string, payload: object) => {
		const result = await app.evaluate(
			(_, body) => riftCore.send(body),
			body({ kind, expectedPosition: position, payload }),
		);
		if (!result.ok) throw new Error(`${kind}: ${JSON.stringify(result)}`);
		position = result.position as number;
		return result.facts ?? [];
	};
	await send("career.load", { id });
	do {
		const { view } = await app.evaluate(
			(_, body) => riftCore.query(body),
			body({ kind: "season.overview", params: {} }),
		);
		if (view?.day === null || view?.day === undefined)
			throw new Error("The season ended first");
		const facts = await send("season.playDay", { day: view.day });
		const pending = facts.find(
			({ type }) => type === "competition.seriesPending",
		);
		if (pending)
			await send("season.simulateSeries", { series: pending.series });
	} while (!(await done()));
}

/** Creates a career from the main menu, which opens its home. */
async function newCareer(
	app: ElectronApplication,
	page: Page,
	name: string,
	ironman = false,
) {
	await page
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("region", { name: "Career" })
		.getByRole("button", { name: "New" })
		.click();
	await page.getByRole("button", { name: "Next" }).click();
	await page.getByRole("textbox", { name: "Name" }).fill(name);
	if (ironman)
		await page
			.getByRole("radiogroup", { name: "Ironman" })
			.getByRole("radio", { name: "Yes" })
			.click();
	await enterCareer(app, () =>
		page.getByRole("button", { name: "Start" }).click(),
	);
	await expect(
		page.getByRole("heading", { name: "Home", level: 1 }),
	).toBeVisible();
}

/** Goes from the career to «Cargar» through the main menu. */
async function loadScreen(page: Page) {
	await page.getByRole("button", { name: "Main menu" }).click();
	await page
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("region", { name: "Career" })
		.getByRole("button", { name: "Load" })
		.click();
	return page.getByRole("list", { name: "Saved careers" });
}

const gameDateOf = (row: Locator) =>
	row.locator("dt:text-is('Game date') + dd");

test("E1: creates two careers, opens, continues, exports, imports and deletes", async ({
	playwright,
}, testInfo) => {
	const files = testInfo.outputPath("files");
	mkdirSync(files);
	const path = join(files, "First.rlcareer");
	const { app, page } = await launch(
		playwright,
		testInfo.outputPath("profile"),
	);
	try {
		await newCareer(app, page, "First");
		await page.getByRole("button", { name: "Main menu" }).click();
		await newCareer(app, page, "Second");
		const list = await loadScreen(page);
		const rows = list.getByRole("listitem");
		// The last opened first: the one created last.
		await expect(rows).toHaveCount(2);
		await expect(rows.nth(0)).toHaveAccessibleName("Second");
		await expect(rows.nth(1)).toHaveAccessibleName("First");

		// Opening the second row makes it the last opened.
		await enterCareer(app, () =>
			rows.nth(1).getByRole("button", { name: "Open" }).click(),
		);
		await expect(
			page.getByRole("heading", { name: "Home", level: 1 }),
		).toBeVisible();
		const first = await careerNamed(page, "First");
		const second = await careerNamed(page, "Second");
		await play(app, first.id);
		const played = await careerNamed(page, "First");
		expect(played.gameDate > first.gameDate).toBe(true);

		// «Continuar» opens the last opened career, not the last created.
		await page.getByRole("button", { name: "Main menu" }).click();
		await enterCareer(app, () =>
			page
				.getByRole("navigation", { name: "Main menu" })
				.getByRole("region", { name: "Career" })
				.getByRole("button", { name: "Continue" })
				.click(),
		);
		await expect(
			page.getByRole("heading", { name: "Home", level: 1 }),
		).toBeVisible();
		expect(
			(await careerNamed(page, "First")).lastOpened > played.lastOpened,
		).toBe(true);
		expect((await careerNamed(page, "Second")).lastOpened).toBe(
			second.lastOpened,
		);
		await loadScreen(page);
		await expect(rows.nth(0)).toHaveAccessibleName("First");
		await expect(gameDateOf(rows.nth(0))).toHaveText(shown(played.gameDate));
		await expect(gameDateOf(rows.nth(1))).toHaveText(shown(second.gameDate));

		// Exporting and importing it gives a third career at the same date.
		await app.evaluate(({ dialog }, path) => {
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
			dialog.showOpenDialog = async () => ({
				canceled: false,
				filePaths: [path],
			});
		}, path);
		await rows.nth(0).getByRole("button", { name: "Export" }).click();
		await expect.poll(() => existsSync(path)).toBe(true);
		// The imported career opens at once (#1490).
		await enterCareer(app, () =>
			page.getByRole("button", { name: "Import" }).click(),
		);
		await expect(
			page.getByRole("heading", { name: "Home", level: 1 }),
		).toBeVisible();
		await loadScreen(page);
		await expect(rows).toHaveCount(3);
		const imported = list.getByRole("listitem", {
			name: "First (2)",
			exact: true,
		});
		await expect(gameDateOf(imported)).toHaveText(shown(played.gameDate));

		// Deleting one leaves two.
		await list
			.getByRole("listitem", { name: "Second", exact: true })
			.getByRole("button", { name: "Delete" })
			.click();
		await page
			.getByRole("alertdialog", { name: "Delete Second?" })
			.getByRole("button", { name: "Delete" })
			.click();
		await expect(rows).toHaveCount(2);
		expect((await careers(page)).map(({ name }) => name).sort()).toEqual([
			"First",
			"First (2)",
		]);
	} finally {
		await app.close();
	}
});

test("E2: restores a monthly backup and an ironman career has no «Copias»", async ({
	playwright,
}, testInfo) => {
	const { app, page } = await launch(
		playwright,
		testInfo.outputPath("profile"),
	);
	try {
		await newCareer(app, page, "Normal");
		const start = await careerNamed(page, "Normal");
		const month = (iso: string) => iso.slice(0, 7);
		// Past the start of the next month, and one more day after its copy.
		await play(
			app,
			start.id,
			async () =>
				month((await careerNamed(page, "Normal")).gameDate) !==
				month(start.gameDate),
		);
		const crossed = (await careerNamed(page, "Normal")).gameDate;
		const copy = `month-${month(crossed)}`;
		// The copy captures the save that crossed the month (#1470). Wait for
		// it to appear before playing the next day and testing restoration.
		await expect
			.poll(async () => {
				const listed = await page.evaluate(
					(id) => window.riftlegends.careers.backups(id),
					start.id,
				);
				return listed.ok && listed.backups.map((backup) => backup.copy);
			})
			.toEqual([copy]);
		const backup = await page.evaluate(
			(id) => window.riftlegends.careers.backups(id),
			start.id,
		);
		const copyDate = backup.ok ? (backup.backups[0]?.gameDate ?? "") : "";
		// One more day: the user's series may leave the rest of it to play (#1035).
		await play(
			app,
			start.id,
			async () => (await careerNamed(page, "Normal")).gameDate !== crossed,
		);
		const current = await careerNamed(page, "Normal");
		expect(copyDate < current.gameDate).toBe(true);

		const list = await loadScreen(page);
		const row = list.getByRole("listitem", { name: "Normal", exact: true });
		await expect(gameDateOf(row)).toHaveText(shown(current.gameDate));
		await row.getByRole("button", { name: "Backups" }).click();
		const backups = page.getByRole("alertdialog", {
			name: "Backups of Normal",
		});
		await backups
			.getByRole("listitem", { name: shown(copyDate) })
			.getByRole("button", { name: "Restore" })
			.click();
		await enterCareer(app, () =>
			page
				.getByRole("alertdialog", {
					name: `Restore the backup of ${shown(copyDate)}?`,
				})
				.getByRole("button", { name: "Restore" })
				.click(),
		);
		// The restored career opens at once (#1490).
		await expect(backups).toBeHidden();
		await expect(
			page.getByRole("heading", { name: "Home", level: 1 }),
		).toBeVisible();
		await loadScreen(page);
		await expect(gameDateOf(row)).toHaveText(shown(copyDate));

		// The career it replaced is the safety backup.
		await row.getByRole("button", { name: "Backups" }).click();
		await expect(
			backups.getByRole("listitem", { name: shown(current.gameDate) }),
		).toContainText("Safety backup");
		await backups.getByRole("button", { name: "Close" }).click();

		await page.getByRole("button", { name: "Main menu" }).click();
		await newCareer(app, page, "Hardcore", true);
		await loadScreen(page);
		const ironman = list.getByRole("listitem", {
			name: "Hardcore",
			exact: true,
		});
		await expect(ironman).toContainText("Ironman");
		await expect(ironman.getByRole("button", { name: "Open" })).toBeVisible();
		await expect(ironman.getByRole("button", { name: "Backups" })).toHaveCount(
			0,
		);
		await expect(row.getByRole("button", { name: "Backups" })).toBeVisible();
	} finally {
		await app.close();
	}
});
