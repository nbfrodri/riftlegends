import type {
	ContentDatabase,
	DraftAdvice,
	DraftView,
} from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { layout, sizes } from "./draft-layout";
import { expect, test } from "./fixtures";

test.use({ appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" } });

test("T1, T8, U4: the career keeps the assistant after promotion and shows their advice on demand", async ({
	electronApp,
	appWindow: page,
}) => {
	await expect(
		page.getByRole("navigation", { name: "Main menu" }),
	).toBeVisible();
	const game = await careerSession(electronApp);
	const team = "Gen.G";
	await game.send("career.create", {
		team,
		content: "real",
		seed: 5,
		name: "Draft",
		ironman: false,
	});
	let series: string | undefined;
	while (!series) {
		const { day } = await game.query<{ day: number }>("season.overview");
		const facts = await game.send("season.playDay", { day });
		series = facts.find((f) => f.type === "competition.seriesPending")?.series;
	}
	await game.send("season.playSeries", { series });
	for (;;) {
		const { turn } = await game.query<DraftView>("draft.view");
		if (!turn) throw new Error("no draft");
		if (turn.team === team && turn.action === "ban") break;
		await game.send("draft.ai", turn.team === team ? { coach: true } : {});
	}
	const { staff } = await game.query<ContentDatabase>("content.database");
	const person = staff?.positions[team]?.assistantCoach;
	const helper = staff?.members.find(({ id }) => id === person);
	if (!helper) throw new Error("no assistant");
	const advice = await game.query<DraftAdvice>("draft.advice");
	expect(advice.assistant).toEqual({
		name: helper.name,
		level: helper.levels.assistantCoach,
	});
	expect(advice.options).toHaveLength(3);
	await game.send("staff.assign", {
		team,
		post: { role: "headCoach" },
		person,
	});
	expect(await game.query<DraftAdvice>("draft.advice")).toEqual(advice);
	await game.end();

	await page.reload();
	await enterCareer(electronApp, () =>
		page
			.getByRole("region", { name: "Career" })
			.getByRole("button", { name: "Continue" })
			.click(),
	);
	const ask = page.getByRole("button", { name: "Ask for help" });
	await expect(ask).toBeEnabled();
	const panel = page.getByRole("region", { name: /Your assistant coach,/ });
	const options = panel.getByRole("button");
	for (const viewport of sizes) {
		await page.setViewportSize(viewport);
		const before = await layout(page);
		await ask.click();
		await expect(options).toHaveCount(3);
		await expect(panel.getByRole("heading", { level: 3 })).toContainText(
			helper.name,
		);
		await expect(panel).toBeInViewport({ ratio: 1 });
		expect(await layout(page)).toEqual(before);
		expect(
			await panel.evaluate(
				(node) =>
					node.scrollWidth <= node.clientWidth &&
					document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
		await page.keyboard.press("Escape");
		await expect(ask).toBeFocused();
	}
	await ask.press("Enter");
	await options.first().click();
	await expect(page.locator("[data-ban-preview]")).toBeVisible();
	await page.getByRole("button", { name: "Confirm ban" }).click();
	await expect(panel).toHaveCount(0);
});
