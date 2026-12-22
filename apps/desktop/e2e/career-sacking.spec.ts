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
// every offer down ends, and opens on its summary (W5). In Spanish, the
// screens fit with an offer from every other club and five clubs behind.

declare const riftCore: { send(body: string): Promise<unknown> };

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

const EN = {
	menu: "Main menu",
	sidebar: "Sidebar",
	home: "Home",
	career: "Career",
	proceed: "Continue",
};
const ES: typeof EN = {
	menu: "Menú principal",
	sidebar: "Barra lateral",
	home: "Inicio",
	career: "Carrera",
	proceed: "Continuar",
};

const menu = (page: Page, text = EN) =>
	page.getByRole("navigation", { name: text.menu });
const sidebarOf = (page: Page, text = EN) =>
	page.getByRole("complementary", { name: text.sidebar });
const homeOf = (page: Page, text = EN) =>
	page.getByRole("heading", { name: text.home, level: 1 });

/** Opens the last career from the main menu. */
async function openCareer(app: ElectronApplication, text = EN) {
	const page = await app.firstWindow();
	await enterCareer(app, () =>
		menu(page, text)
			.getByRole("region", { name: text.career })
			.getByRole("button", { name: text.proceed })
			.click(),
	);
	await expect(homeOf(page, text)).toBeVisible();
	return page;
}

const OTHERS = [
	"shoal",
	"breakwater",
	"sunspoke",
	"nightjar",
	"switchyard",
	"longreach",
	"flintwake",
];

/**
 * The closed career with an offer from every other club, as many vacancies of
 * one day could bring, and five clubs behind it, four of which sacked the user.
 */
function crowd(file: string) {
	const db = new DatabaseSync(file);
	try {
		const state = JSON.parse(
			String(db.prepare("SELECT state FROM state").get()?.state),
		);
		state.offers = OTHERS.map((team) => ({
			offerId: `offer-2026-0-${team}`,
			team,
			expires: 20,
			kind: "vacancy",
		}));
		state.history = [
			{ season: 2024, objectives: [{ id: "a", met: true }] },
			{
				season: 2025,
				objectives: [
					{ id: "a", met: true },
					{ id: "b", met: false },
				],
			},
		];
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
		const clubs = [...OTHERS.slice(0, 4), "forge"];
		const rows = clubs.flatMap((team, index) => {
			const year = 2026 - (clubs.length - 1 - index);
			const arrived = { kind: "arrived", position: index, year, team, day: 0 };
			if (team === "forge") return [arrived];
			return [
				arrived,
				{ kind: "objective", year, team, met: true },
				{ kind: "objective", year, team, met: false },
				{
					kind: "sacked",
					position: index,
					year,
					team,
					day: 200,
					reason: "repeated",
				},
			];
		});
		db.exec("DELETE FROM projections_trajectory");
		const insert = db.prepare(
			"INSERT INTO projections_trajectory (row) VALUES (?)",
		);
		for (const row of rows) insert.run(JSON.stringify(row));
	} finally {
		db.close();
	}
}

/** Main answers the next command as the core does when the disk is full. */
const failNextSave = (app: ElectronApplication) =>
	app.evaluate(() => {
		const send = riftCore.send.bind(riftCore);
		riftCore.send = async () => {
			riftCore.send = send;
			return {
				ok: false,
				error: { code: "save-failed", params: { reason: "disk-full" } },
			};
		};
	});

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

test("in Spanish, every club's offer and five clubs fit, and a failed save is told over the offers", async ({
	playwright,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "es-ES", env: { RIFT_E2E_CORE: "1" } },
		);
	let app = await launch();
	let file = "";
	try {
		await expect(menu(await app.firstWindow(), ES)).toBeVisible();
		const game = await careerSession(app);
		const created = await game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 5,
			name: "Ofertas",
			ironman: false,
		});
		const id = created.find(({ type }) => type === "career.created")?.id;
		file = join(profileDir, "careers", `${id}.sqlite`);
	} finally {
		await app.close();
	}
	crowd(file);

	app = await launch();
	try {
		const page = await openCareer(app, ES);
		await expect(
			page.getByText("Tienes 7 ofertas de otros clubes"),
		).toBeVisible();
		await expectToFit(page, homeOf(page, ES));

		await page.getByRole("button", { name: "Ver ofertas" }).click();
		const offers = page.getByRole("dialog", {
			name: "Ofertas de otros clubes",
		});
		await expect(offers.getByRole("row")).toHaveCount(OTHERS.length + 1);
		// Only the list scrolls: the way out and the reputation stay in sight.
		await expectToFit(page, offers.getByRole("button", { name: "Cerrar" }));

		// The save of the answer fails: the alert is reached over the dialog.
		await offers
			.getByRole("button", { name: "Rechazar la oferta de Shoal" })
			.click();
		await failNextSave(app);
		await page.getByRole("button", { name: "Rechazar oferta" }).click();
		const alert = page.getByRole("alertdialog", {
			name: "No se pudo guardar",
		});
		await expect(
			alert.getByRole("button", { name: "Entendido" }),
		).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(alert).toHaveCount(0);
		await page.getByRole("button", { name: "Rechazar oferta" }).click();
		await expect(offers.getByRole("row")).toHaveCount(OTHERS.length);
		await offers.getByRole("button", { name: "Cerrar" }).click();

		await sidebarOf(page, ES)
			.getByRole("button", { name: "Tu trayectoria" })
			.click();
		const clubs = page.getByRole("region", { name: "Clubes" }).getByRole("row");
		await expect(clubs).toHaveCount(6);
		await expectToFit(page, clubs.first());
	} finally {
		await app.close();
	}
});
