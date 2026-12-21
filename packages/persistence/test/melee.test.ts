import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { matchContent } from "@rift-legends/contracts";
import { loadRealContent, packagedMatchContent } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { openCareer } from "../index";
import { withMeleeChampions } from "../melee";
import { tempDir, writeFrozen } from "./toy";

// The v11 migration of a career's content copy (#1548): each champion says
// whether it is melee, which the fights read since. A copy saved before has
// champions without it.

const dir = tempDir();
// Parse the full snapshot once during collection, as in core/content/real.test.ts.
const realMatch = loadRealContent().match;

const copy = (champions: object[]) =>
	JSON.stringify({ match: { champions, rules: {} }, draft: {} });
const championsOf = (json: string) => JSON.parse(json).match.champions;
const without = (champions: readonly { melee: boolean }[]) =>
	champions.map(({ melee: _, ...rest }) => rest);

describe("the content copy with the melee champions of #1548", () => {
	it("says of each champion whether it is melee, as this build's real and fictional content", () => {
		for (const content of [packagedMatchContent, realMatch]) {
			const migrated = championsOf(
				withMeleeChampions(copy(without(content.champions))),
			);
			expect(migrated).toEqual(content.champions);
		}
	});

	it("leaves a champion it does not know ranged", () => {
		expect(
			championsOf(
				withMeleeChampions(
					copy([{ id: "unknown", cc: 1, mobility: 1, frontline: 1 }]),
				),
			),
		).toEqual([
			{ id: "unknown", cc: 1, mobility: 1, frontline: 1, melee: false },
		]);
	});

	it("does nothing to a copy that has it", () => {
		const once = withMeleeChampions(
			copy([{ id: "Leona", cc: 8, mobility: 3, frontline: 9 }]),
		);
		expect(withMeleeChampions(once)).toBe(once);
	});

	it("leaves a copy without champions as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withMeleeChampions(json)).toBe(json);
	});
});

describe("a saved career of schema v10", () => {
	it("opens with melee champions in a content copy the match accepts", () => {
		const path = join(dir(), "v10-melee.sqlite");
		writeFrozen(path, "schema-v10.sql");

		openCareer(path).close();

		const saved = new DatabaseSync(path);
		const { json } = saved.prepare("SELECT json FROM content").get() as {
			json: string;
		};
		saved.close();
		const { match } = JSON.parse(json);
		expect(matchContent.safeParse(match).success).toBe(true);
		expect(
			match.champions.find((c: { id: string }) => c.id === "cragbell").melee,
		).toBe(true);
	});
});
