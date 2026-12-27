import { DatabaseSync } from "node:sqlite";

// The contracts of the user's squad in a saved career (plan 15, #1890): some
// end this year, one is for sale and another asks to renew.

interface Contract {
	player?: string;
	team: string;
	salary: number;
	untilSeason: number;
	estimated?: string[];
}

/** `raise` multiplies the wages of the players, to go over the cap. */
export function seedSquad(file: string, team: string, raise = 1) {
	const db = new DatabaseSync(file);
	try {
		const state = JSON.parse(
			String(db.prepare("SELECT state FROM state").get()?.state),
		);
		const own = (state.contracts as Contract[]).filter(
			(contract) => contract.player && contract.team === team,
		);
		for (const [index, contract] of own.entries()) {
			contract.untilSeason = 2026 + (index % 3);
			contract.salary = Math.round(contract.salary * raise);
		}
		state.market.listed = [own[0]?.player];
		state.market.requests = [
			{
				player: own[1]?.player,
				kind: "renew",
				window: 0,
				until: 20,
				status: "open",
			},
		];
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
	} finally {
		db.close();
	}
}
