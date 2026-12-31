import type { DatabaseSync } from "node:sqlite";
import { STAFF_ATTRIBUTES } from "@rift-legends/contracts";
import { careerWithNews } from "./career-news-flow";
import { expect, test } from "./fixtures";

// The last day of the frozen season, with an assistant working as an analyst.
function addAnalyst(db: DatabaseSync) {
	const person = {
		id: "iris",
		name: "Iris",
		team: "forge",
		birthDate: "1997",
		languages: ["en"],
		knownRole: { role: "assistantCoach" },
		attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 50])),
	};
	db.prepare(
		"UPDATE content SET json = json_set(json, '$.match.staff', json(?))",
	).run(JSON.stringify([person]));
	const posts = { analysts: ["iris"], positionalCoaches: {} };
	db.prepare(
		"UPDATE state SET state = json_set(state, '$.staffPositions.forge', json(?))",
	).run(JSON.stringify(posts));
}

test("the database keeps the new role and level after the preseason is reopened", async ({
	playwright,
}, info) => {
	const { app, page, resume } = await careerWithNews(playwright, {
		profileDir: info.outputPath("profile"),
		systemLocale: "en-US",
		prepare: addAnalyst,
	});
	try {
		await page.setViewportSize({ width: 1280, height: 720 });
		const sidebar = page.getByRole("complementary", { name: "Sidebar" });
		await sidebar.getByRole("button", { name: "Continue" }).click();
		const board = page.getByRole("dialog", { name: "Board meeting" });
		await expect(board).toContainText("Objectives for the 2027 season");
		await board.getByRole("button", { name: "Close" }).click();
		await sidebar.getByRole("button", { name: "Main menu" }).click();
		await resume();
		await sidebar.getByRole("button", { name: "Database" }).click();
		await page.getByRole("radio", { name: "Staff" }).check({ force: true });
		const row = page.getByRole("row", { name: /Iris/ });
		await expect(row).toContainText("Analyst");
		await expect(row.getByRole("cell", { name: /^51\b/ })).toBeVisible();
	} finally {
		await app.close();
	}
});
