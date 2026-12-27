import * as fc from "fast-check";
import { expect, test, vi } from "vitest";
import type { SeasonSession } from "./handlers";
import { teamProfile } from "./team-profile";

test.each(["en", "da"])(
	"the fifth champion follows ID order under %s collation",
	async (locale) => {
		const original = String.prototype.localeCompare;
		const compare = vi
			.spyOn(String.prototype, "localeCompare")
			.mockImplementation(function (this: string, other: string) {
				return original.call(this, other, locale);
			});
		try {
			const ids = ["A", "B", "C", "D", "Z", "Ä"];
			await fc.assert(
				fc.property(
					fc.shuffledSubarray(ids, { minLength: ids.length }),
					(champions) => {
						const team = "forge";
						const lines = champions.map((champion) => ({
							team,
							champion,
							player: "mid",
							kills: 0,
							deaths: 0,
							assists: 0,
							damage: 0,
						}));
						const state = {
							season: {
								content: {
									match: { teams: [{ id: team, chemistry: [] }] },
									content: { players: [] },
								},
								records: new Map([
									[
										"s",
										{
											teams: [team, "shoal"],
											score: [1, 0],
											games: [{ duration: 900, lines }],
										},
									],
								]),
							},
						} as unknown as SeasonSession;
						const profile = teamProfile(state, { team });
						expect(
							"stats" in profile &&
								profile.stats.champions.map((row) => row.champion),
						).toEqual(ids.slice(0, 5));
					},
				),
			);
		} finally {
			compare.mockRestore();
		}
	},
);

test("shows only the chemistry pairs in which both play (#2143)", () => {
	const player = (id: string, role: string, sub = false) => ({
		id,
		team: "forge",
		role,
		sub,
	});
	const counted = { a: "mid", b: "jungle", value: 70 };
	const chemistry = [
		{ a: "benched", b: "jungle", value: 40 },
		{ a: "jungle", b: "benched", value: 40 },
		counted,
	];
	const state = {
		season: {
			content: {
				match: { teams: [{ id: "forge", chemistry }] },
				content: {
					players: [
						player("mid", "mid"),
						player("jungle", "jungle"),
						player("benched", "mid", true),
					],
				},
			},
			records: new Map(),
		},
	} as unknown as SeasonSession;
	expect(teamProfile(state, { team: "forge" })).toMatchObject({
		chemistry: [counted],
	});
});
