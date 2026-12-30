import { readFileSync } from "node:fs";
import { encodeLog, type MatchContent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { fictionalMatchContent } from "../match/fixtures/content";
import { matchSetup } from "../match/fixtures/setup";
import { playGame } from "../match/play";

/** The facts of a golden file, without its header. */
const golden = (name: string) => {
	const text = readFileSync(
		new URL(`./fixtures/${name}`, import.meta.url),
		"utf8",
	);
	return text.slice(text.indexOf("\n") + 1);
};

const { rules } = fictionalMatchContent;
/** The summoner spells worth nothing: none counts, none is spent (#374). */
const noSpells = {
	...rules.cooldowns.spells,
	flash: 0,
	teleport: 0,
	ignite: 0,
	exhaust: 0,
	heal: 0,
	barrier: 0,
	cleanse: 0,
};

/** Nexus towers that never rebuild, as before #883. */
const NEVER_REBUILT = 60 * 600;

const played = (match: MatchContent) =>
	encodeLog(
		playGame(matchSetup({ match })).facts.map((fact, position) => ({
			...fact,
			position,
		})),
	);

describe("C1 · neutral switches", () => {
	it("with the ultimates and spells worth nothing and no window, a game is the one before #339 byte for byte", () => {
		// Main at `SIM_VERSION` 19, with the only other change of #339 applied
		// (the top's assist weight of K6, 12 to 8), the communication of
		// #768 in objectives and ganks (the content has none under 50) and the
		// per-player form of #770. Nexus towers do not rebuild (#883). Since
		// #904 the reference is this code with the switches off: the exact
		// timing and the rebuilt nexus towers read no ultimate or spell; since
		// #338, the spikes of levels and items are off too.
		const neutral: MatchContent = {
			...fictionalMatchContent,
			rules: {
				...rules,
				nexusTowerRespawn: NEVER_REBUILT,
				cooldowns: {
					ult: { ...rules.cooldowns.ult, points: 0, keyPoints: 0, window: 0 },
					spells: noSpells,
				},
				// The tower gold of K16 (#339) goes back to what it was.
				economy: { ...rules.economy, tower: [1600, 1600, 1600, 1600] },
				// No power spikes for levels and items (#338).
				spikes: { level: 0, item: 0 },
			},
		};
		expect(played(neutral)).toBe(golden("neutral-42.golden"));
	});

	it("with the spells worth nothing, a game is the one before #374 byte for byte", () => {
		// Main at `SIM_VERSION` 22 with the communication of #768 and the
		// per-player form of #770: the gank reads its lane ahead on a copy of
		// its stream, so no draw moves. Nexus towers do not rebuild (#883).
		// Regenerated with the switches off since #904, as above.
		const neutral: MatchContent = {
			...fictionalMatchContent,
			rules: {
				...rules,
				nexusTowerRespawn: NEVER_REBUILT,
				cooldowns: { ...rules.cooldowns, spells: noSpells },
				spikes: { level: 0, item: 0 },
			},
		};
		expect(played(neutral)).toBe(golden("neutral-374-42.golden"));
	});
});
