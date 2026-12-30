import { DatabaseSync } from "node:sqlite";

// What the market of a saved career has told (plan 17, G1 and V1; #1887,
// #1888): offers in its state, and what is over among its facts, as if it had
// been played. Of a career just created, whose first window is open.

export interface Seeded {
	/** The offers under way, with only what they differ in. */
	readonly offers?: readonly (Record<string, unknown> & {
		player: string;
		from: string;
	})[];
	/** What the market told, in order, with its day. */
	readonly facts?: readonly { type: string; day: number }[];
}

export interface MarketTools {
	/** The club and the contract of a player. */
	readonly signed: (player: string) => {
		team: string;
		salary: number;
		buyout: number;
	};
}

/** The id the core gives to the only offer of a club for a player. */
const offerId = (from: string, player: string) =>
	`market-2026-0-${from}-${player}`;

/** An offer that is over: made, answered by each one and, if signed, moved. */
function closedOffer(
	{
		from,
		to,
		player,
		day,
		fee = 0,
		salary = 200_000,
		kind = to === null ? "sign" : "transfer",
		decision,
	}: {
		from: string;
		to: string | null;
		player: string;
		day: number;
		fee?: number;
		salary?: number;
		kind?: string;
		decision?: object;
	},
	answers: readonly (readonly [by: string, answer: string, ask?: number])[],
	signed = false,
) {
	const id = offerId(from, player);
	return [
		{
			type: "market.offerMade",
			day,
			offerId: id,
			from,
			to,
			player,
			round: 1,
			kind,
			fee,
			salary,
			buyout: salary * 2,
			years: 2,
			...(decision && { decision }),
		},
		...answers.map(([by, answer, ask]) => ({
			type: "market.offerAnswered",
			day,
			offerId: id,
			by,
			answer,
			...(ask !== undefined && { ask }),
		})),
		...(signed
			? [{ type: "market.transferred", day, player, from: to, to: from, fee }]
			: []),
	];
}

export function seedMarket(file: string, seed: (tools: MarketTools) => Seeded) {
	const db = new DatabaseSync(file);
	try {
		const row = db.prepare("SELECT position, state FROM state").get();
		const state = JSON.parse(String(row?.state));
		const content = JSON.parse(
			String(db.prepare("SELECT json FROM content").get()?.json),
		);
		const signed = (player: string) => {
			const contract = state.contracts.find(
				(own: { player?: string }) => own.player === player,
			);
			const { team } =
				content.content.players.find(
					(own: { id: string }) => own.id === player,
				) ?? {};
			if (!contract || !team) throw new Error(`${player} is in no club`);
			return { ...contract, team };
		};
		const { offers = [], facts = [] } = seed({ signed });
		state.market.negotiations = offers.map((offer) => ({
			offerId: offerId(offer.from, offer.player),
			to: signed(offer.player).team,
			kind: "transfer",
			round: 1,
			fee: 0,
			salary: signed(offer.player).salary,
			years: 2,
			season: 2026,
			window: 0,
			status: "received",
			...offer,
		}));
		const first = Number(row?.position);
		const insert = db.prepare("INSERT INTO facts VALUES (?, ?, ?)");
		for (const [index, fact] of facts.entries()) {
			const position = first + index;
			insert.run(position, fact.type, JSON.stringify({ ...fact, position }));
		}
		db.prepare("UPDATE state SET state = ?, position = ?").run(
			JSON.stringify(state),
			first + facts.length,
		);
	} finally {
		db.close();
	}
}

/** A club of another league. */
const ABROAD = "Fnatic";

/** A window of Gen.G's with something of everything, and its league busy. */
export function busyWindow({ signed }: MarketTools): Seeded {
	const raise = (player: string, times: number) =>
		Math.round(signed(player).salary * times);
	const needed = {
		points: { need: 30, level: -4 },
		profile: { profile: "winNow", points: -3 },
	};
	const better = { points: { need: 5, level: 12, cost: -4 } };
	const move = (
		day: number,
		player: string,
		from: string,
		fee: number,
		decision: object,
	) =>
		closedOffer(
			{ from, to: signed(player).team, player, day, fee, decision },
			[
				["club", "accept"],
				["player", "accept"],
			],
			true,
		);
	const ended = (day: number, player: string) => ({
		type: "contract.expired",
		day,
		player,
		team: signed(player).team,
	});
	return {
		offers: [
			{
				player: "Kiin",
				from: "Hanwha Life Esports",
				fee: Math.round(signed("Kiin").buyout / 4),
				salary: raise("Kiin", 3),
			},
			{
				player: "Ruler",
				from: "T1",
				kind: "buyout",
				fee: signed("Ruler").buyout,
			},
			{
				player: "Painter",
				from: "Gen.G",
				fee: Math.round(signed("Painter").buyout * 0.9),
				salary: raise("Painter", 0.6),
				round: 2,
				status: "open",
				asks: { by: "player", amount: raise("Painter", 1) },
			},
		],
		facts: [
			ended(-45, "Lehends"),
			ended(-45, "Pyosik"),
			ended(-45, "Life"),
			ended(-45, "Peter~da61a7bece1897a5"),
			...move(-38, "VicLa", "Nongshim RedForce", 640_000, needed),
			...move(-31, "Effort", "DN SOOPers", 230_000, better),
			...move(-31, "Career", ABROAD, 480_000, needed),
			...move(-24, "Aiming", "Hanwha Life Esports", 2_450_000, better),
			...move(-17, "Bluffing", "HANJIN BRION", 0, needed),
			// Enough of them for the list to scroll in the smallest window.
			...["Oner", "Bdd", "Zeus", "Peyz", "Cuzz"].flatMap((player) =>
				closedOffer(
					{
						from: "Gen.G",
						to: signed(player).team,
						player,
						day: -12,
						fee: 900_000,
					},
					[["club", "reject"]],
				),
			),
			...closedOffer(
				{
					from: "Gen.G",
					to: "T1",
					player: "Keria",
					day: -10,
					fee: 1_200_000,
				},
				[["club", "reject"]],
			),
			...closedOffer(
				{
					from: "Gen.G",
					to: "KT Rolster",
					player: "Pollu",
					day: -3,
					fee: 280_000,
				},
				[
					["club", "accept"],
					["player", "reject"],
				],
			),
			...closedOffer(
				{
					from: "Gen.G",
					to: "Kiwoom DRX",
					player: "Minous",
					day: -3,
					fee: 310_000,
				},
				[
					["club", "accept"],
					["player", "accept"],
				],
				true,
			),
		],
	};
}
