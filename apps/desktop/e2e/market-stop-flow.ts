import { DatabaseSync } from "node:sqlite";
import type { ElectronApplication, Page } from "@playwright/test";
import { careerSession } from "./career-session";

// What the tests of the stops of the market (#1743) share: a career in the
// November its next season starts, with something left to answer in it.

const STOP = [
	["The market opens", "Se abre el mercado"],
	["News from the market", "Novedades del mercado"],
	["Something ends today", "Algo acaba hoy"],
	["Last day of the market", "Último día de mercado"],
].flat();

/**
 * Closes the stop of the market whenever it is in the way: the clubs of the AI
 * may want one of the user's players on any of its days (#1763).
 */
export const closeMarketStops = (page: Page) =>
	page.addLocatorHandler(
		page.getByRole("dialog", { name: new RegExp(`^(${STOP.join("|")})$`) }),
		(stop) => stop.getByRole("button", { name: /^(Close|Cerrar)$/ }).click(),
	);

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
