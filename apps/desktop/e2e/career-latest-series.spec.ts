import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ElectronApplication } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expect, launchApp, test } from "./fixtures";

// #1747, with the real core: every series of Home's «Latest series» opens,
// after the career is closed and opened again, also those played with an
// older version of the simulation, whose maps cannot be replayed (#1302).

/**
 * A new career that plays until the user's team has five series, each of
 * them simulated: every one is an AI series, replayed from its seed.
 */
async function careerWithFiveSeries(app: ElectronApplication) {
	const game = await careerSession(app);
	const created = await game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 5,
		name: "Latest series",
		ironman: false,
	});
	const id = created.find(({ type }) => type === "career.created")?.id;
	if (!id) throw new Error("no career.created");
	const recent = async () =>
		(await game.query<{ recent: unknown[] }>("career.overview")).recent;
	while ((await recent()).length < 5) {
		const { day } = await game.query<{ day: number }>("season.overview");
		const facts = await game.send("season.playDay", { day });
		const pending = facts.find(
			({ type }) => type === "competition.seriesPending",
		)?.series;
		if (pending) await game.send("season.simulateSeries", { series: pending });
	}
	return id;
}

/**
 * Marks every other series of the user's team as played with the simulation
 * before this build's, as a career an update finds (plan 13, D4).
 */
function playedWithAnOlderVersion(file: string, team: string) {
	const db = new DatabaseSync(file);
	try {
		const rows = db.prepare("SELECT id, record FROM series").all() as {
			id: string;
			record: string;
		}[];
		const update = db.prepare("UPDATE series SET record = ? WHERE id = ?");
		const records = rows.map(({ id, record }) => ({
			id,
			record: JSON.parse(record) as {
				teams: string[];
				versions: { sim: number };
			},
		}));
		records
			.filter(({ record }) => record.teams.includes(team))
			.forEach(({ id, record }, i) => {
				if (i % 2) return;
				record.versions.sim -= 1;
				update.run(JSON.stringify(record), id);
			});
	} finally {
		db.close();
	}
}

test("each latest series on Home opens after reopening the career, also one played with an older version", async ({
	playwright,
}, testInfo) => {
	test.setTimeout(240_000);
	const profileDir = testInfo.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "en-US", env: { RIFT_E2E_CORE: "1" } },
		);

	const first = await launch();
	let id: string;
	try {
		await expect(
			(await first.firstWindow()).getByRole("navigation", {
				name: "Main menu",
			}),
		).toBeVisible();
		id = await careerWithFiveSeries(first);
	} finally {
		await first.close();
	}
	playedWithAnOlderVersion(
		join(profileDir, "careers", `${id}.sqlite`),
		"forge",
	);

	const app = await launch();
	try {
		const page = await app.firstWindow();
		await enterCareer(app, () =>
			page
				.getByRole("navigation", { name: "Main menu" })
				.getByRole("region", { name: "Career" })
				.getByRole("button", { name: "Continue" })
				.click(),
		);
		const home = page.getByRole("heading", { name: "Home", level: 1 });
		await expect(home).toBeVisible();
		const latest = page
			.getByRole("main")
			.getByRole("region", { name: "Latest series", exact: true })
			.getByRole("button");
		await expect(latest).toHaveCount(5);
		let records = 0;
		for (let i = 0; i < 5; i++) {
			await latest.nth(i).click();
			await expect(
				page.getByRole("heading", { level: 1, name: /^\w+ vs \w+$/ }),
			).toBeVisible();
			// Its result, with its maps or, without them, from its record.
			await expect(
				page.getByRole("region", { name: "Series winner" }),
			).toBeVisible();
			const record = page.getByText(
				"This series cannot be replayed because it was played with another version of the game. Its result and stats are kept.",
			);
			if (await record.isVisible()) records++;
			await page.getByRole("button", { name: "Back", exact: true }).click();
			await expect(home).toBeVisible();
		}
		// Both kinds were opened.
		expect(records).toBeGreaterThan(0);
		expect(records).toBeLessThan(5);
	} finally {
		await app.close();
	}
});
