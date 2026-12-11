import { expect, test } from "vitest";
import { type MeasuredPlayer, measureNatures } from "./nature-scores.ts";

// Plan 40 §3 «Asignación», P1–P3: axis scores from the measured leans.

type Values = MeasuredPlayer["values"];

/** Twelve players of a role with 24 games that spread every metric around 0. */
const cohort = (role: MeasuredPlayer["role"]) =>
	Array.from({ length: 12 }, (_, i): [string, MeasuredPlayer] => {
		// Powers of two keep the means exact, so a neutral player scores exactly 0.
		const lean = (i - 5.5) / 128;
		return [
			`peer${i}-${role}`,
			{
				role,
				games: 24,
				values: {
					goldShare: lean,
					gold14Share: -lean,
					killShare: lean / 2,
					deathShare: -lean,
					earlyDeaths: lean * 8,
					killParticipation: -lean,
					csShare: lean,
					damagePerGold: lean * 4,
					playChampions: -lean * 8,
					peelChampions: lean * 8,
					pool: 8 + lean * 32,
				},
				behindGames: 0,
			},
		];
	});

const neutral: Values = {
	goldShare: 0,
	gold14Share: 0,
	killShare: 0,
	deathShare: 0,
	earlyDeaths: 0,
	killParticipation: 0,
	csShare: 0,
	damagePerGold: 0,
	playChampions: 0,
	peelChampions: 0,
	pool: 8,
};

const natureOf = (
	role: MeasuredPlayer["role"],
	values: Values,
	extra: Partial<MeasuredPlayer> = {},
) =>
	measureNatures(
		new Map([
			...cohort(role),
			[
				"me",
				{
					role,
					games: 40,
					values: { ...neutral, ...values },
					behindGames: 0,
					...extra,
				},
			],
		]),
	).get("me");

test("the highest axis score is the primary, on the side its sign says (P2)", () => {
	expect(natureOf("mid", { goldShare: 0.05, killShare: 0.03 })?.primary).toBe(
		"star",
	);
	expect(natureOf("mid", { deathShare: 0.06, earlyDeaths: 0.5 })?.primary).toBe(
		"aggressive",
	);
	expect(
		natureOf("mid", { deathShare: -0.06, earlyDeaths: -0.5 })?.primary,
	).toBe("calculated");
	expect(natureOf("top", { pool: 5 })?.primary).toBe("specialist");
	expect(
		natureOf("support", { peelChampions: 0.5, playChampions: -0.5 })?.primary,
	).toBe("protector");
});

test("only axes reliable in the role count (P1): no pool natures in jungle, no risk in top", () => {
	const jungle = natureOf("jungle", { pool: 2, damagePerGold: 0.02 });
	expect(jungle?.primary).toBe("teamfighter");
	expect(jungle?.secondary).toBeUndefined();
	expect(natureOf("top", { deathShare: 0.1, earlyDeaths: 1 })).toBeUndefined();
});

test("a league without timelines scores the axes without the 14:00 terms (P1)", () => {
	const { gold14Share: _, earlyDeaths: __, ...lpl } = neutral;
	const nature = natureOf("mid", { ...lpl, goldShare: 0.05, killShare: 0.03 });
	expect(nature?.primary).toBe("star");
});

test("a secondary of another axis needs a score of 0.5 (P2)", () => {
	const both = natureOf("mid", {
		goldShare: 0.06,
		killShare: 0.04,
		damagePerGold: 0.2,
	});
	expect(both).toEqual({ primary: "star", secondary: "teamfighter" });
	const faint = natureOf("mid", {
		goldShare: 0.06,
		killShare: 0.04,
		damagePerGold: 0.005,
	});
	expect(faint).toEqual({ primary: "star" });
});

test("no nature when no axis leans either way (P2): it is estimated", () => {
	expect(natureOf("jungle", { damagePerGold: -0.2 })).toBeUndefined();
});

test("fewer games pull the scores towards zero", () => {
	const values = { goldShare: 0.06, killShare: 0.04, damagePerGold: 0.15 };
	expect(natureOf("mid", values, { games: 200 })?.secondary).toBe(
		"teamfighter",
	);
	expect(natureOf("mid", values, { games: 8 })).toEqual({ primary: "star" });
});

test("a weak side may not die more than the role when behind (P3)", () => {
	const poor = { goldShare: -0.06, killShare: -0.04, damagePerGold: 0.03 };
	expect(
		natureOf("mid", poor, { behindGames: 6, behindDeathLean: -0.02 })?.primary,
	).toBe("weakside");
	expect(
		natureOf("mid", poor, { behindGames: 6, behindDeathLean: 0.02 })?.primary,
	).toBe("teamfighter");
});

test("with fewer than four games behind, the death share of all games decides (P3)", () => {
	const poor = {
		goldShare: -0.06,
		killShare: -0.04,
		damagePerGold: 0.03,
		deathShare: 0.001,
	};
	expect(
		natureOf("mid", poor, { behindGames: 3, behindDeathLean: -0.5 })?.primary,
	).toBe("teamfighter");
});
