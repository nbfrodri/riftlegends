import type { ElectronApplication } from "@playwright/test";
import type { CareerTitles } from "@rift-legends/contracts";
import { careerSession } from "./career-session";
import { expect } from "./fixtures";

/** A new fictional career of Forge, played until somebody wins a title. */
export async function playToFirstTitle(app: ElectronApplication) {
	await expect(
		(await app.firstWindow()).getByRole("navigation", {
			name: "Menú principal",
		}),
	).toBeVisible();
	const game = await careerSession(app);
	await game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 5,
		name: "Historial",
		ironman: false,
	});
	for (;;) {
		const { titles } = await game.query<CareerTitles>("career.titles");
		const champion = titles.find((title) => title.champion)?.champion;
		if (champion) return champion.team;
		const { day } = await game.query<{ day: number }>("season.overview");
		const facts = await game.send("season.playDay", { day });
		const pending = facts.find(
			({ type }) => type === "competition.seriesPending",
		)?.series;
		if (pending) await game.send("season.simulateSeries", { series: pending });
	}
}
