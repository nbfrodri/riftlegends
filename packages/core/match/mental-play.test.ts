import { describe, expect, it } from "vitest";
import { edge } from "./contests/edge";
import { matchSetup } from "./fixtures/setup";
import type { MentalEdge } from "./mental";
import { createMatch } from "./state";

const neutral: MentalEdge = {
	general: { total: 0, causes: [] },
	byContest: {},
	variance: {
		top: 10000,
		jungle: 10000,
		mid: 10000,
		bot: 10000,
		support: 10000,
	},
};
const withMental = (blue: Partial<MentalEdge>, red: Partial<MentalEdge> = {}) =>
	matchSetup({
		mental: { blue: { ...neutral, ...blue }, red: { ...neutral, ...red } },
	});

describe("the mental layer in play", () => {
	it("adds its general causes to every contest", () => {
		const state = createMatch(
			withMental({
				general: { total: 50000, causes: [{ key: "momentum", points: 50000 }] },
			}),
		);
		for (const contest of ["lane", "fight", "siege"] as const) {
			expect(edge(state, contest).causes).toContainEqual({
				key: "momentum",
				points: 50000,
			});
		}
	});

	it("adds shotcalling and adaptation only to their contests", () => {
		const state = createMatch(
			withMental(
				{},
				{
					byContest: {
						objective: {
							total: 30000,
							causes: [{ key: "shotcalling", points: 30000 }],
						},
					},
				},
			),
		);
		expect(edge(state, "objective").causes).toContainEqual({
			key: "shotcalling",
			points: -30000,
		});
		expect(edge(state, "lane").causes.map((c) => c.key)).not.toContain(
			"shotcalling",
		);
	});

	it("plays as before without a mental layer", () => {
		expect(createMatch(matchSetup()).context.blue.form).toEqual(
			createMatch(withMental({})).context.blue.form,
		);
	});
});
