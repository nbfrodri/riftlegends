import type { PlaywrightWorkerArgs } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expect, launchApp } from "./fixtures";

// Plan 22 (#2044): a fictional career whose last week, at the end of its
// season, tells three things of the user's club; the weeks before are quiet.

interface Launch {
	profileDir: string;
	systemLocale: "es-ES" | "en-US";
}

const NAMES = {
	"es-ES": { menu: "Menú principal", career: "Carrera", resume: "Continuar" },
	"en-US": { menu: "Main menu", career: "Career", resume: "Continue" },
};

/** Plays the season, closes the app and opens the career on Inicio. */
export async function careerWithNews(
	playwright: PlaywrightWorkerArgs["playwright"],
	{ profileDir, systemLocale }: Launch,
) {
	const says = NAMES[systemLocale];
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale, env: { RIFT_E2E_CORE: "1" } },
		);
	const first = await launch();
	try {
		const page = await first.firstWindow();
		await expect(
			page.getByRole("navigation", { name: says.menu }),
		).toBeVisible();
		const game = await careerSession(first);
		await game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 7,
			name: "News",
			ironman: false,
		});
		for (;;) {
			const { day } = await game.query<{ day: number | null }>(
				"season.overview",
			);
			if (day === null) break;
			const facts = await game.send("season.playDay", { day });
			const pending = facts.find(
				({ type }) => type === "competition.seriesPending",
			)?.series;
			if (pending)
				await game.send("season.simulateSeries", { series: pending });
		}
	} finally {
		await first.close();
	}
	const app = await launch();
	const page = await app.firstWindow();
	const resume = () =>
		enterCareer(app, () =>
			page
				.getByRole("region", { name: says.career })
				.getByRole("button", { name: says.resume })
				.click(),
		);
	await resume();
	return { app, page, resume };
}
