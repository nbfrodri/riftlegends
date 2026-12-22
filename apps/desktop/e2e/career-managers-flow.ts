import { DatabaseSync } from "node:sqlite";
import type { ElectronApplication } from "@playwright/test";
import { careerSession } from "./career-session";

// What the tests of the AI managers (#1762) share: a career with a series
// played, whose user has an offer of Shoal.

/** Creates a career and plays it up to `series` series of its own, simulated. */
export async function playSeries(app: ElectronApplication, series: number) {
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
export function offerOfShoal(file: string) {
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
