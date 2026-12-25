import type { AiContent, Role } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts/roles";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { indexContent } from "../content/content-index";
import { loadRealContent } from "../content/real";
import {
	type CrossingSide,
	compIdentity,
	crossingSide,
} from "../match/composition/crossings";
import { SCALE } from "../math";
import { abs } from "../math/int";
import type { Scored } from "./choose";
import { withCrossings } from "./crossings";
import { type Shape, shapedContent } from "./fixtures/crossings";
import { points, scenario } from "./fixtures/scenario";

// Steps of the draft: a pick with three rival picks shown, a ban of the second
// phase and the final pick.
const THIRD_PICK = 11;
const LATE_BAN = 12;
const FINAL_PICK = 19;

const POKE: Shape[] = [
	{ id: "poke-mid", role: "mid", archetypes: ["poke"], kit: ["siege"] },
	{ id: "poke-bot", role: "bot", archetypes: ["poke", "carry"] },
	{ id: "poke-support", role: "support", archetypes: ["poke"] },
];
const TANK: Shape = { id: "tank", role: "top", archetypes: ["tank"] };
const CARRY: Shape = { id: "carry", role: "bot", archetypes: ["carry"] };
/** Completes front-to-back with the tank and the carry: poke beats it by 3. */
const GUARD: Shape = {
	id: "guard",
	role: "support",
	archetypes: ["utility"],
	kit: ["disengage"],
};
const PLAIN: Shape = {
	id: "plain",
	role: "support",
	archetypes: ["utility"],
};
const CONTENT = shapedContent([
	...POKE,
	TANK,
	CARRY,
	GUARD,
	PLAIN,
	{ id: "plain-mid", role: "mid", archetypes: ["utility"] },
	{ id: "plain-jungle", role: "jungle", archetypes: ["utility"] },
]);

const ids = (shapes: readonly Shape[]) => shapes.map((s) => s.id);
const scored = (champion: string): Scored => ({
	champion,
	components: [{ key: "meta", points: 4 * SCALE }],
});

function crossingOf(
	champion: string,
	step: number,
	forge: readonly string[],
	shoal: readonly string[],
	content: AiContent = CONTENT,
) {
	const [candidate] = withCrossings(
		scenario({ content, step, picks: { forge, shoal } }),
		[scored(champion)],
	);
	return points([...(candidate as Scored).components], "crossing");
}

describe("C9: what a pick does to the crossing", () => {
	it("costs points to walk into a crossing the rival wins", () => {
		// 3 points of poke over front-to-back, three of five picks shown and 0.4
		// tier points each.
		expect(crossingOf("guard", THIRD_PICK, ["tank", "carry"], ids(POKE))).toBe(
			-7_200,
		);
	});

	it("gives points for a crossing the team wins", () => {
		expect(
			crossingOf(
				"poke-support",
				THIRD_PICK,
				["poke-mid", "poke-bot"],
				["tank", "carry", "guard"],
			),
		).toBe(7_200);
	});

	it("counts more the more picks both teams have shown", () => {
		const own = ["tank", "carry", "plain-mid"];
		expect(
			crossingOf("guard", FINAL_PICK, own, [...ids(POKE), "plain-jungle"]),
		).toBe(-9_600);
	});

	it.each([
		["the rival has shown nothing", ["tank", "carry"], []],
		["the rival has no identity yet", ["tank", "carry"], ["poke-mid"]],
		["the pick gives no identity", ["tank"], ids(POKE)],
	])("says nothing when %s", (_, own, rival) => {
		const candidate = scored("guard");
		expect(
			withCrossings(
				scenario({
					content: CONTENT,
					step: THIRD_PICK,
					picks: { forge: own, shoal: rival },
				}),
				[candidate],
			),
		).toEqual([candidate]);
	});

	it("says nothing of a tie: the same identity on both sides", () => {
		expect(
			crossingOf(
				"poke-support",
				THIRD_PICK,
				["poke-mid", "poke-bot"],
				ids(POKE),
			),
		).toBe(0);
	});

	it("scores the change, not the crossing the picks already lose", () => {
		const own = ["tank", "carry", "guard"];
		expect(crossingOf("plain-mid", FINAL_PICK, own, ids(POKE))).toBe(0);
	});

	it("puts a flex pick in the lane the other picks leave free", () => {
		// 1-3-1 needs both side lanes: the duelist is a mid, so the pusher that
		// plays mid or top goes top.
		const content = shapedContent([
			TANK,
			CARRY,
			GUARD,
			{
				id: "pusher",
				role: "mid",
				flex: "top",
				archetypes: ["splitpush"],
			},
			{ id: "duelist", role: "mid", archetypes: ["utility"], kit: ["duel"] },
			{
				id: "holder",
				role: "support",
				archetypes: ["utility"],
				kit: ["siege"],
			},
		]);
		expect(
			crossingOf(
				"holder",
				THIRD_PICK,
				["pusher", "duelist"],
				["tank", "carry", "guard"],
				content,
			),
		).toBe(7_200);
	});

	it("still reads a rival whose picks do not fit five lanes", () => {
		const supports = ["poke-support", "poke-support-2", "poke-support-3"];
		const content = shapedContent([
			TANK,
			CARRY,
			GUARD,
			...supports.map(
				(id): Shape => ({
					id,
					role: "support",
					archetypes: ["poke"],
					kit: ["siege"],
				}),
			),
		]);
		expect(
			crossingOf("guard", THIRD_PICK, ["tank", "carry"], supports, content),
		).toBe(-7_200);
	});

	it("leaves a champion the content does not know as it is", () => {
		expect(crossingOf("nobody", THIRD_PICK, ["tank", "carry"], ids(POKE))).toBe(
			0,
		);
	});
});

describe("C9: what a ban denies the rival", () => {
	it("gives points for the champion that would beat the team", () => {
		expect(
			crossingOf(
				"poke-support",
				LATE_BAN,
				["tank", "carry", "guard"],
				["poke-mid", "poke-bot"],
			),
		).toBe(7_200);
	});

	it("never costs points: the rival may take its own bad crossing", () => {
		expect(crossingOf("guard", LATE_BAN, ids(POKE), ["tank", "carry"])).toBe(0);
	});

	it("says nothing before the team has picks", () => {
		expect(crossingOf("poke-support", 0, [], ["poke-mid", "poke-bot"])).toBe(0);
	});
});

describe("C9: it is the crossing of the match", () => {
	const content = loadRealContent().draft;
	const { champions } = indexContent(content);
	const only = (role: Role) =>
		content.champions
			.filter(
				({ positions: [first, ...rest] }) =>
					!rest.length && first?.role === role,
			)
			.map((c) => c.id);
	const lineup = fc.tuple(
		...ROLES.map((role) => fc.constantFrom(...only(role))),
	);
	const champion = (id: string | undefined) => {
		const found = champions.get(id ?? "");
		if (!found) throw new Error(`Unknown champion ${id}`);
		return { ...found, positions: undefined };
	};
	const sideOf = ([top, jungle, mid, bot, support]: readonly string[]) =>
		crossingSide({
			top: champion(top),
			jungle: champion(jungle),
			mid: champion(mid),
			bot: champion(bot),
			support: champion(support),
		});
	const worth = (own: CrossingSide, rival: CrossingSide) =>
		compIdentity(own, rival, "fight", "mid").points +
		compIdentity(own, rival, "siege", "mid").points;

	it("tells two final picks apart by what the engine gives each line-up", async () => {
		let apart = 0;
		await fc.assert(
			fc.property(
				lineup,
				lineup,
				fc.constantFrom(...only("support")),
				(own, rival, other) => {
					const shown = own.slice(0, 4);
					const of = (pick: string) =>
						crossingOf(pick, FINAL_PICK, shown, rival, content);
					const engine = (pick: string) =>
						worth(sideOf([...shown, pick]), sideOf(rival));
					const pick = own[4] as string;
					const difference = of(pick) - of(other);
					if (difference !== 0) apart++;
					// 0.4 tier points per point; each pick rounds once.
					const expected = (engine(pick) - engine(other)) * 4;
					expect(abs(difference * 10 - expected)).toBeLessThanOrEqual(10);
				},
			),
			{ seed: 352, numRuns: 300 },
		);
		expect(apart).toBeGreaterThan(20);
	});
});
