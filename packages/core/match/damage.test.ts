import { ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SCALE } from "../math";
import { CHAMPION_KINDS, type ChampionKind } from "./champion-kind";
import {
	DAMAGE_SHARE,
	damageWeights,
	type Performance,
	performance,
	playerDamage,
	teamDamage,
} from "./damage";
import { PLAYER_FORM, TEAM_FORM } from "./form";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const by = (parts: readonly number[]) =>
	Object.fromEntries(ROLES.map((role, i) => [role, parts[i]])) as Record<
		Role,
		number
	>;
type Kinds = Record<Role, ChampionKind | null>;
const none: Kinds = {
	top: null,
	jungle: null,
	mid: null,
	bot: null,
	support: null,
};
const kinds = fc.record(
	Object.fromEntries(
		ROLES.map((role) => [
			role,
			fc.option(fc.constantFrom(...CHAMPION_KINDS), { nil: null }),
		]),
	) as Record<Role, fc.Arbitrary<ChampionKind | null>>,
);
const kind = fc.option(fc.constantFrom(...CHAMPION_KINDS), { nil: null });
/** The pro mean game: 1,959 s. */
const MEAN = 1959;
/** Every player as the pros of his role and kind: the share is the weight. */
const even = ROLES.map(() => SCALE);
const TEAM = 80_000;
/** A line with no kills on the team and an average day. */
const quiet: Performance = { kills: 0, assists: 0, teamKills: 0, form: 0 };
/** A line of a team with kills: his kills and assists of the team's. */
const line = fc
	.record({
		teamKills: fc.integer({ min: 1, max: 40 }),
		kills: fc.nat(40),
		assists: fc.nat(40),
		form: fc.integer({ min: -2 * PLAYER_FORM, max: 2 * PLAYER_FORM }),
	})
	.map(({ teamKills, kills, assists, form }) => {
		const own = kills % (teamKills + 1);
		return {
			teamKills,
			kills: own,
			assists: assists % (teamKills - own + 1),
			form,
		};
	});

describe("R2 · damage by role, champion kind and game length (#326)", () => {
	it("role damage shares are the 100 % of the team", () => {
		expect(sum(Object.values(DAMAGE_SHARE))).toBe(10_000);
	});

	it("with average lines the split keeps the team total for any kinds and length", async () => {
		await fc.assert(
			fc.property(fc.nat(300_000), kinds, fc.nat(4000), (team, k, seconds) => {
				const parts = playerDamage(team, damageWeights(k, seconds), even);
				expect(sum(parts)).toBe(team);
				expect(parts.every((n) => n >= 0)).toBe(true);
			}),
		);
	});

	it("without kinds, at the pro mean length, it follows the role", () => {
		const parts = by(playerDamage(TEAM, damageWeights(none, MEAN), even));
		expect(parts.bot).toBeGreaterThan(parts.mid);
		expect(parts.mid).toBeGreaterThan(parts.top);
		expect(parts.top).toBeGreaterThan(parts.jungle);
		expect(parts.jungle).toBeGreaterThan(parts.support);
		expect(damageWeights(none, MEAN)).toEqual(
			ROLES.map((role) => DAMAGE_SHARE[role]),
		);
	});

	it("a mage support out-damages an enchanter with the same performance", () => {
		const mage = by(
			playerDamage(
				TEAM,
				damageWeights({ ...none, support: "mage" }, MEAN),
				even,
			),
		);
		const enchanter = by(
			playerDamage(
				TEAM,
				damageWeights({ ...none, support: "enchanter" }, MEAN),
				even,
			),
		);
		expect(mage.support).toBeGreaterThan(enchanter.support);
	});

	it("a tank top deals less than a mage top", () => {
		const tank = by(
			playerDamage(TEAM, damageWeights({ ...none, top: "tank" }, MEAN), even),
		);
		const mage = by(
			playerDamage(TEAM, damageWeights({ ...none, top: "mage" }, MEAN), even),
		);
		expect(tank.top).toBeLessThan(mage.top);
	});

	it("the ADC's share grows with the game and the top's and support's shrink", () => {
		const short = by(damageWeights(none, 25 * 60));
		const long = by(damageWeights(none, 40 * 60));
		expect(long.bot).toBeGreaterThan(short.bot);
		expect(long.top).toBeLessThan(short.top);
		expect(long.support).toBeLessThan(short.support);
	});

	it("the length stops counting outside the pro P5–P95 (1,501–2,553 s)", () => {
		expect(damageWeights(none, 600)).toEqual(damageWeights(none, 1501));
		expect(damageWeights(none, 4000)).toEqual(damageWeights(none, 2553));
		expect(damageWeights(none, 1600)).not.toEqual(damageWeights(none, 1501));
	});

	it("the support never out-damages the ADC with the same performance", async () => {
		await fc.assert(
			fc.property(kinds, fc.nat(4000), (team, seconds) => {
				const parts = by(
					playerDamage(TEAM, damageWeights(team, seconds), even),
				);
				expect(parts.support).toBeLessThan(parts.bot);
			}),
		);
	});
});

describe("K47 · team damage from the pro box scores (#1132)", () => {
	const none0 = { kills: 0, deaths: 0, assists: 0 };

	it("a team deals nothing before the game starts", () => {
		expect(teamDamage(0, none0, 0)).toBe(0);
	});

	it("each kill, death and assist adds the pro amount", () => {
		const base = teamDamage(MEAN, none0, 0);
		expect(teamDamage(MEAN, { ...none0, kills: 1 }, 0) - base).toBe(1443);
		expect(teamDamage(MEAN, { ...none0, deaths: 1 }, 0) - base).toBe(468);
		expect(teamDamage(MEAN, { ...none0, assists: 1 }, 0) - base).toBe(278);
	});

	it("damage per minute grows with the game at the same pace of kills", () => {
		const perMinute = (minutes: number) =>
			teamDamage(
				minutes * 60,
				{ kills: minutes / 2, deaths: minutes / 2, assists: minutes },
				0,
			) / minutes;
		expect(perMinute(25)).toBeLessThan(perMinute(32));
		expect(perMinute(32)).toBeLessThan(perMinute(40));
	});

	it("never goes down as the game, the kills, the deaths, the assists or the team's day grow", async () => {
		await fc.assert(
			fc.property(
				fc.nat(4000),
				fc.nat(40),
				fc.nat(40),
				fc.nat(100),
				fc.integer({ min: -TEAM_FORM, max: TEAM_FORM - 1 }),
				fc.constantFrom("seconds", "kills", "deaths", "assists", "form"),
				(seconds, kills, deaths, assists, form, grow) => {
					const box = { kills, deaths, assists };
					const before = teamDamage(seconds, box, form);
					const after =
						grow === "seconds"
							? teamDamage(seconds + 1, box, form)
							: grow === "form"
								? teamDamage(seconds, box, form + 1)
								: teamDamage(seconds, { ...box, [grow]: box[grow] + 1 }, form);
					expect(after).toBeGreaterThanOrEqual(before);
					expect(before).toBeGreaterThanOrEqual(0);
				},
			),
		);
	});

	it("the team's day moves it by the pro spread: under a quarter at the edge of the roll", () => {
		const box = { kills: 12, deaths: 12, assists: 28 };
		const average = teamDamage(MEAN, box, 0);
		const best = teamDamage(MEAN, box, TEAM_FORM);
		const worst = teamDamage(MEAN, box, -TEAM_FORM);
		expect(best).toBeGreaterThan(average);
		expect(worst).toBeLessThan(average);
		expect(best).toBeLessThan((average * 5) / 4);
		expect(worst).toBeGreaterThan((average * 3) / 4);
	});
});

describe("K47 · each player's line moves his damage (#1132)", () => {
	it("a team without kills and an average day keeps the share", () => {
		for (const role of ROLES)
			expect(performance(role, null, quiet)).toBe(SCALE);
	});

	it("more of the team's kills, more assists or a better day never deal less", async () => {
		await fc.assert(
			fc.property(
				fc.constantFrom(...ROLES),
				kind,
				line,
				fc.constantFrom("kills", "assists", "form"),
				(role, k, l, grow) => {
					// A player assists only the kills he did not score.
					fc.pre(grow === "form" || l.kills + l.assists < l.teamKills);
					const more =
						grow === "form"
							? { ...l, form: l.form + PLAYER_FORM / 10 }
							: grow === "kills"
								? { ...l, kills: l.kills + 1 }
								: { ...l, assists: l.assists + 1 };
					expect(performance(role, k, more)).toBeGreaterThanOrEqual(
						performance(role, k, l),
					);
				},
			),
		);
	});

	it("a line like the pros' of its role and kind keeps the share", () => {
		// A mid tank scores 14.77 % and assists 51.94 % of the team's kills.
		expect(
			performance("mid", "tank", {
				kills: 1477,
				assists: 5194,
				teamKills: 10_000,
				form: 0,
			}),
		).toBe(SCALE);
	});

	it("a better day deals more, the rest equal", () => {
		for (const role of ROLES)
			expect(
				performance(role, null, { ...quiet, form: PLAYER_FORM / 2 }),
			).toBeGreaterThan(performance(role, null, quiet));
	});

	it("scoring more of the team's kills deals more", () => {
		const of2 = (kills: number) =>
			performance("mid", "mage", {
				kills,
				assists: 2,
				teamKills: 10,
				form: 0,
			});
		expect(of2(6)).toBeGreaterThan(of2(2));
	});

	it("never drops a line under a tenth of its share (the lowest pro line is 13.5 %)", async () => {
		await fc.assert(
			fc.property(fc.constantFrom(...ROLES), kind, line, (role, k, l) => {
				expect(performance(role, k, l)).toBeGreaterThanOrEqual(SCALE / 10);
			}),
		);
	});

	it("a better line takes a larger part of the team's damage from the rest", () => {
		const weights = damageWeights(none, MEAN);
		const good = playerDamage(TEAM, weights, [SCALE + 3000, ...even.slice(1)]);
		const plain = playerDamage(TEAM, weights, even);
		expect(good[0]).toBeGreaterThan(plain[0] as number);
		good.slice(1).forEach((damage, i) => {
			expect(damage).toBeLessThanOrEqual(plain[i + 1] as number);
		});
		expect(sum(good)).toBe(TEAM);
	});

	it("the split keeps the team total for any lines", async () => {
		await fc.assert(
			fc.property(
				fc.nat(300_000),
				kinds,
				fc.array(fc.integer({ min: SCALE / 10, max: 3 * SCALE }), {
					minLength: 5,
					maxLength: 5,
				}),
				(team, k, lines) => {
					const parts = playerDamage(team, damageWeights(k, MEAN), lines);
					expect(sum(parts)).toBe(team);
					expect(parts.every((n) => n >= 0)).toBe(true);
				},
			),
		);
	});
});
