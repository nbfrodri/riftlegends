import type {
	ContentDatabase,
	DraftAdvice,
	DraftView,
} from "@rift-legends/contracts";
import type { CoreBridge } from "../src/main/core-bridge";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { layout, sizes } from "./draft-layout";
import { expect, test } from "./fixtures";

declare const riftCore: CoreBridge;
declare const releaseAdvice: () => void;

test.use({
	seedAssetCache: true,
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
});

test("T1, T8, U4: the career keeps the assistant after promotion and shows their advice on demand", async ({
	electronApp,
	appWindow: page,
}) => {
	// The seeded cache lacks the official sounds and the network is off (#555).
	const resume = page.getByRole("button", { name: "Continue", exact: true });
	await resume.click();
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

	// The longest name in the header, which must be whole, and the first answer
	// held until the test lets it go.
	await electronApp.evaluate(() => {
		const { query } = riftCore;
		const held = new Promise<void>((resolve) => {
			Object.assign(globalThis, { releaseAdvice: resolve });
		});
		riftCore.query = async (body) => {
			const answer = (await query(body)) as {
				view?: { assistant?: { name: string } };
			};
			const { kind } = JSON.parse(body) as { kind: string };
			if (kind === "draft.advice") await held;
			if (kind === "draft.advice" && answer.view?.assistant)
				answer.view.assistant.name = "Maximiliano Fernández de Córdoba";
			return answer as never;
		};
	});
	await page.reload();
	await resume.click();
	await enterCareer(electronApp, () =>
		page
			.getByRole("region", { name: "Career" })
			.getByRole("button", { name: "Continue" })
			.click(),
	);
	const ask = page.getByRole("button", { name: "Ask for help" });
	await expect(ask).toBeEnabled();
	const panel = page.getByRole("region", { name: /^Your assistant coach/ });
	const options = panel.getByRole("button");
	// The header is as tall while the answer loads as with the name in it.
	const header = async () =>
		(await panel.locator("[data-help-header]").boundingBox())?.height;
	await ask.click();
	const loading = await header();
	await expect(options).toHaveCount(0);
	await electronApp.evaluate(() => releaseAdvice());
	await expect(options).toHaveCount(3);
	expect(loading).toBe(await header());
	await page.keyboard.press("Escape");
	for (const viewport of sizes) {
		await page.setViewportSize(viewport);
		const before = await layout(page);
		await ask.click();
		await expect(options).toHaveCount(3);
		const name = panel.getByText("Maximiliano Fernández de Córdoba");
		await expect(name).toBeVisible();
		expect(
			await name.evaluate((node) => node.scrollWidth <= node.clientWidth),
		).toBe(true);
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
