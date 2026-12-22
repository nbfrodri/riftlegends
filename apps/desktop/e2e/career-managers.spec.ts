import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ElectronApplication, Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expectToFit } from "./fit";
import { expect, launchApp, test } from "./fixtures";

// Plan 52, V4 (#1762), with the real core: the user takes the offer of another
// club after the first series of the season. Inicio tells who took the old
// one, whose page shows the new manager, and the manager the user replaced has
// a trajectory that ends that day. It is all there after reopening.

/** Plays the open career up to `series` series of its own, simulated. */
async function playSeries(app: ElectronApplication, series: number) {
	const game = await careerSession(app);
	const created = await game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 5,
		name: "Managers",
		ironman: false,
	});
	for (let played = 0; played < series; ) {
		const { day } = await game.query<{ day: number }>("season.overview");
		const facts = await game.send("season.playDay", { day });
		const pending = facts.find(
			({ type }) => type === "competition.seriesPending",
		);
		if (!pending) continue;
		await game.send("season.simulateSeries", { series: pending.series });
		played++;
	}
	return created.find(({ type }) => type === "career.created")?.id;
}

/** Leaves the closed career an offer of Shoal, whose manager is Vexel. */
function offerOfShoal(file: string) {
	const db = new DatabaseSync(file);
	try {
		const state = JSON.parse(
			String(db.prepare("SELECT state FROM state").get()?.state),
		);
		state.offers = [
			{ offerId: "offer-1", team: "shoal", expires: 300, kind: "vacancy" },
		];
		for (const manager of state.managers)
			if (manager.team === "shoal") manager.nick = "Vexel";
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
	} finally {
		db.close();
	}
}

async function openCareer(app: ElectronApplication) {
	const page = await app.firstWindow();
	await enterCareer(app, () =>
		page
			.getByRole("region", { name: "Career" })
			.getByRole("button", { name: "Continue" })
			.click(),
	);
	return page;
}

const home = (page: Page) =>
	page.getByRole("heading", { name: "Home", level: 1 });
const title = (page: Page, name: string) =>
	page.getByRole("heading", { name, level: 1, exact: true });
const strip = (page: Page) =>
	page.getByRole("region", { name: "Manager", exact: true });

test("the user changes club and sees who manages the old one", async ({
	playwright,
}, testInfo) => {
	test.setTimeout(180_000);
	const profileDir = testInfo.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "en-US", env: { RIFT_E2E_CORE: "1" } },
		);
	let app = await launch();
	let id: unknown;
	try {
		await app.firstWindow();
		id = await playSeries(app, 1);
	} finally {
		await app.close();
	}
	offerOfShoal(join(profileDir, "careers", `${id}.sqlite`));

	let news = "";
	app = await launch();
	try {
		const page = await openCareer(app);
		await page.getByRole("button", { name: "See offers" }).click();
		await page
			.getByRole("button", { name: "Accept the offer from Shoal" })
			.click();
		await page.getByRole("button", { name: "Accept offer" }).click();
		await page
			.getByRole("dialog", { name: "Board meeting" })
			.getByRole("button", { name: "Close" })
			.click();

		const row = page
			.getByRole("list", { name: "Manager changes" })
			.getByRole("button", { name: "is the new manager of Forge" });
		await expect(row).toContainText("Your former club");
		news = (await row.textContent()) ?? "";
		const nick = news.split(" is the new manager")[0] as string;
		await expectToFit(page, home(page));

		await row.click();
		await expect(title(page, "Forge")).toBeVisible();
		await expect(strip(page)).toContainText(nick);
		await expectToFit(page, strip(page));

		await strip(page).getByRole("button", { name: "See track record" }).click();
		await expect(title(page, nick)).toBeVisible();
		const clubs = page.getByRole("region", { name: "Clubs" }).getByRole("row");
		await expect(clubs.nth(1)).toContainText(/Forge.*Arrived on.*Current club/);
		await expectToFit(page, clubs.first());
		await page.getByRole("button", { name: "Back" }).click();
		await expect(title(page, "Forge")).toBeVisible();
		await page.getByRole("button", { name: "Back" }).click();
		await expect(home(page)).toBeVisible();
	} finally {
		await app.close();
	}

	app = await launch();
	try {
		const page = await openCareer(app);
		await expect(
			page
				.getByRole("list", { name: "Manager changes" })
				.getByRole("button", { name: "Forge" }),
		).toHaveText(news);
	} finally {
		await app.close();
	}
});
