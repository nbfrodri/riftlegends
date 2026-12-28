import { DatabaseSync } from "node:sqlite";
import type { ElectronApplication } from "@playwright/test";
import { careerSession } from "./career-session";

// What the tests of the stops of the market (#1743) share: a career in the
// November its next season starts, with something left to answer in it.

interface Overview {
	readonly year: number;
	readonly day: number | null;
}

/** Plays a career's first season, its series simulated, into the next one. */
export async function playToNovember(
	app: ElectronApplication,
	career: { team: string; content: "fictional" | "real"; seed: number },
) {
	const game = await careerSession(app);
	const created = await game.send("career.create", {
		name: "November",
		ironman: false,
		sacking: false,
		...career,
	});
	for (;;) {
		const { day } = await game.query<Overview>("season.overview");
		if (day === null) break;
		const facts = await game.send("season.playDay", { day });
		for (const { type, series } of facts)
			if (type === "competition.seriesPending")
				await game.send("season.simulateSeries", { series });
	}
	await game.send("career.nextSeason", {});
	return String(created.find(({ type }) => type === "career.created")?.id);
}

/** Plays the career's days up to `last`, on which it rests. */
export async function restOn(
	app: ElectronApplication,
	{ id, last }: { id: string; last: number },
) {
	const game = await careerSession(app);
	await game.send("career.load", { id });
	for (;;) {
		const { day } = await game.query<Overview>("season.overview");
		if (day === null || day > last) return;
		await game.send("season.playDay", { day });
	}
}

interface Saved {
	contracts: { player?: string; team: string }[];
	market: { negotiations: object[]; requests: object[] };
}

/** Changes the state of a closed career. */
export function editCareer(file: string, change: (state: Saved) => void) {
	const db = new DatabaseSync(file);
	try {
		const row = db.prepare("SELECT state FROM state").get();
		const state = JSON.parse(String(row?.state));
		change(state);
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
	} finally {
		db.close();
	}
}
