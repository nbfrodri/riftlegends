import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ElectronApplication, Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expect, launchApp, test } from "./fixtures";

// Plan 14 §6, U4 (#1104), with the real core: the board sacks the user, who
// waits, takes an offer of the preseason and, back in the career, manages the
// new club with the old one in «Your track record». The same career that turns
// every offer down ends, and opens on its summary (W5).

const SIZES = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
];

interface SavedState {
	history: { season: number; objectives: { id: string; met: boolean }[] }[];
}
interface SavedContent {
	match: { players: { id: string; attributes: Record<string, number> }[] };
}

/**
 * Forces the failure of the closed career: its players are at 0, so its
 * objectives are missed whatever the seed, after a season already missed.
 */
function forceTheSacking(file: string) {
	const db = new DatabaseSync(file);
	try {
		const read = (sql: string) =>
			JSON.parse(String(db.prepare(sql).get()?.json));
		const state: SavedState = read("SELECT state AS json FROM state");
		state.history = [
			{
				season: 2025,
				objectives: [
					{ id: "a", met: false },
					{ id: "b", met: false },
				],
			},
		];
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
		const content: SavedContent = read("SELECT json FROM content");
		for (const { id, attributes } of content.match.players)
			if (id.startsWith("forge-"))
				for (const key of Object.keys(attributes)) attributes[key] = 0;
		db.prepare("UPDATE content SET json = ?").run(JSON.stringify(content));
	} finally {
		db.close();
	}
}

const menu = (page: Page) =>
	page.getByRole("navigation", { name: "Main menu" });
const sidebarOf = (page: Page) =>
	page.getByRole("complementary", { name: "Sidebar" });
const homeOf = (page: Page) =>
	page.getByRole("heading", { name: "Home", level: 1 });

/** Opens the last career from the main menu. */
async function openCareer(app: ElectronApplication) {
	const page = await app.firstWindow();
	await enterCareer(app, () =>
		menu(page)
			.getByRole("region", { name: "Career" })
			.getByRole("button", { name: "Continue" })
			.click(),
	);
	await expect(homeOf(page)).toBeVisible();
	return page;
}

/** «Continue», until one of `until` shows; the meetings in between are closed. */
async function playTo(page: Page, until: ReturnType<Page["locator"]>) {
	const meeting = page.getByRole("dialog", { name: "Board meeting" });
	for (;;) {
		await sidebarOf(page).getByRole("button", { name: "Continue" }).click();
		await expect(meeting.or(until).first()).toBeVisible({ timeout: 60_000 });
		if (await until.first().isVisible()) return;
		await meeting.getByRole("button", { name: "Close" }).click();
	}
}

/** Neither the page nor what holds `inside` scrolls. */
const fits = (inside: ReturnType<Page["locator"]>) =>
	inside.evaluate((node) => {
		for (let el = node.parentElement; el; el = el.parentElement) {
			const { overflowX, overflowY } = getComputedStyle(el);
			const scrolls =
				el === document.scrollingElement ||
				![overflowX, overflowY].every((o) => o === "visible");
			if (
				scrolls &&
				(el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
			)
				return false;
		}
		return true;
	});

async function expectToFit(page: Page, inside: ReturnType<Page["locator"]>) {
	for (const size of SIZES) {
		await page.setViewportSize(size);
		await expect.poll(() => fits(inside), JSON.stringify(size)).toBe(true);
	}
}

test("sacked, the user waits and takes an offer; without one the career ends", async ({
	playwright,
}, testInfo) => {
	test.setTimeout(300_000);
	const profileDir = testInfo.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "en-US", env: { RIFT_E2E_CORE: "1" } },
		);
	const withApp = async <T>(run: (app: ElectronApplication) => Promise<T>) => {
		const app = await launch();
		try {
			return await run(app);
		} finally {
			await app.close();
		}
	};

	const id = await withApp(async (app) => {
		await expect(menu(await app.firstWindow())).toBeVisible();
		const game = await careerSession(app);
		const created = await game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 5,
			name: "Sacked",
			ironman: false,
		});
		return created.find(({ type }) => type === "career.created")?.id;
	});
	const file = join(profileDir, "careers", `${id}.sqlite`);
	const waiting = testInfo.outputPath("waiting.sqlite");
	forceTheSacking(file);

	await withApp(async (app) => {
		const page = await openCareer(app);
		await expect(page.getByRole("meter", { name: "Board trust" })).toHaveCount(
			1,
		);
		await expectToFit(page, homeOf(page));
		await sidebarOf(page).getByRole("button", { name: "Settings" }).click();
		await page.getByRole("tab", { name: "Match" }).click();
		await page
			.getByRole("radiogroup", { name: "When your series comes up" })
			.getByText("Simulate", { exact: true })
			.click();
		await page.getByRole("button", { name: "Back" }).click();

		const meeting = page.getByRole("dialog", { name: "Board meeting" });
		await playTo(page, meeting.getByText("The board sacks you."));
		await meeting.getByRole("button", { name: "Close" }).click();
		await expect(page.getByText("Forge has sacked you")).toBeVisible();
		await expectToFit(page, homeOf(page));

		// The wait goes on without the user, up to the offers of the preseason.
		const offers = page.getByRole("dialog", {
			name: "Offers from other clubs",
		});
		await playTo(page, offers);
		await expectToFit(page, offers.getByRole("table"));
	});
	copyFileSync(file, waiting);

	await withApp(async (app) => {
		const page = await openCareer(app);
		// The offers are still there after reopening (O9).
		await sidebarOf(page).getByRole("button", { name: "Continue" }).click();
		const accept = page.getByRole("button", {
			name: /^Accept the offer from /,
		});
		const club = (await accept.first().getAttribute("aria-label"))?.replace(
			"Accept the offer from ",
			"",
		) as string;
		await accept.first().click();
		await page.getByRole("button", { name: "Accept offer" }).click();
		const meeting = page.getByRole("dialog", { name: "Board meeting" });
		await expect(meeting.getByRole("listitem")).not.toHaveCount(0);
		await meeting.getByRole("button", { name: "Close" }).click();
		await expect(sidebarOf(page).getByText(club)).toBeVisible();
		await app.close();

		await withApp(async (reopened) => {
			const page = await openCareer(reopened);
			await expect(sidebarOf(page).getByText(club)).toBeVisible();
			await sidebarOf(page)
				.getByRole("button", { name: "Your track record" })
				.click();
			const clubs = page
				.getByRole("region", { name: "Clubs" })
				.getByRole("row");
			await expect(clubs).toHaveCount(3);
			await expect(clubs.nth(1)).toContainText(club);
			await expect(clubs.nth(1)).toContainText("Current club");
			await expect(clubs.nth(2)).toContainText(/Forge.*Sacked on/);
			await expectToFit(page, clubs.first());
		});
	});

	copyFileSync(waiting, file);
	await withApp(async (app) => {
		const page = await openCareer(app);
		await sidebarOf(page).getByRole("button", { name: "Continue" }).click();
		const decline = page.getByRole("button", {
			name: /^Decline the offer from /,
		});
		await expect(decline).not.toHaveCount(0);
		for (let left = await decline.count(); left > 0; left--) {
			await expect(decline).toHaveCount(left);
			await decline.first().click();
			await page.getByRole("button", { name: "Decline offer" }).click();
		}
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await playTo(page, page.getByText("End of the career"));
	});
	await withApp(async (app) => {
		const page = await openCareer(app);
		await expect(page.getByText("End of the career")).toBeVisible();
		await expect(
			page.getByRole("region", { name: "Clubs" }).getByRole("row"),
		).toHaveCount(2);
		await expect(
			sidebarOf(page).getByRole("button", { name: "Continue" }),
		).toHaveAccessibleDescription("The career is over.");
		await expectToFit(page, homeOf(page));
	});
});
