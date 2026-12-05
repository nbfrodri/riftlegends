// The v3 migration of a career's content copy (plan 34, #901): each player
// gets the five attributes of plan 34 from their own attributes (decision 5),
// marked as estimated. The level is not recomputed. Frozen like the migration:
// it does not read `PLAYER_ATTRIBUTES`, which later plans may change.

/** The twenty-five of v3, in the order a new career's copy has them. */
const ORDER = [
	"lanes",
	"farming",
	"waves",
	"lanePressure",
	"matchupKnowledge",
	"macro",
	"roaming",
	"vision",
	"anticipation",
	"objectiveControl",
	"teamfight",
	"mechanics",
	"positioning",
	"aggression",
	"skirmishing",
	"composure",
	"resilience",
	"experience",
	"consistency",
	"focus",
	"shotcalling",
	"communication",
	"versatility",
	"workEthic",
	"teamwork",
];

/** Each new attribute is the mean of two of the player's own. */
const FORMULA: Readonly<Record<string, readonly [string, string]>> = {
	lanePressure: ["lanes", "waves"],
	matchupKnowledge: ["lanes", "experience"],
	skirmishing: ["mechanics", "aggression"],
	workEthic: ["consistency", "focus"],
	teamwork: ["communication", "macro"],
};

/** Mean of two integer ratings, rounded half to even. */
const mean = (a: number, b: number) => {
	const half = Math.floor((a + b) / 2);
	return (a + b) % 2 !== 0 && half % 2 !== 0 ? half + 1 : half;
};

type Attributes = Record<string, number>;

interface Copy {
	content?: { players?: { id: string; estimated?: string[] }[] };
	match?: { players?: { id: string; attributes: Attributes }[] };
}

const inOrder = (keys: Iterable<string>) => {
	const set = new Set(keys);
	return [
		...ORDER.filter((key) => set.has(key)),
		...[...set].filter((key) => !ORDER.includes(key)),
	];
};

/** The content copy with the five for each player that lacks them. */
export function withTwentyFiveAttributes(json: string): string {
	const copy = JSON.parse(json) as Copy;
	const added = new Map<string, string[]>();
	for (const player of copy.match?.players ?? []) {
		const { attributes } = player;
		const missing = Object.keys(FORMULA).filter((key) => !(key in attributes));
		if (missing.length === 0) continue;
		const all: Attributes = { ...attributes };
		for (const key of missing) {
			const [a, b] = FORMULA[key] as readonly [string, string];
			const [x, y] = [attributes[a], attributes[b]];
			if (x === undefined || y === undefined)
				throw new Error(`Player ${player.id} has no ${a} or ${b}`);
			all[key] = mean(x, y);
		}
		player.attributes = Object.fromEntries(
			inOrder(Object.keys(all)).map((key) => [key, all[key] as number]),
		);
		added.set(player.id, missing);
	}
	if (added.size === 0) return json;
	for (const player of copy.content?.players ?? []) {
		const missing = added.get(player.id);
		if (missing)
			player.estimated = inOrder([...(player.estimated ?? []), ...missing]);
	}
	return JSON.stringify(copy);
}
