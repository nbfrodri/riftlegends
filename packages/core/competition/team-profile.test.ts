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
									match: { teams: [{ id: team }] },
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
