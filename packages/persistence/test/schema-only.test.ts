import { join } from "node:path";
import { expect, it } from "vitest";
import { openCareer, SCHEMA_VERSION } from "../index";
import { withEmptyPeople } from "../people";
import {
	withBaronAfterPick,
	withDrakeEffects,
	withEarlyFade,
	withGoldWeights,
	withLaneKills,
	withObjectiveRules,
	withPatchGold,
	withPlayChances,
	withSideAndNoBaronPlays,
} from "../rules";
import { peek, tempDir, writeFrozen } from "./toy";

// The core supplies missing managers (#1758), personalities (#1614), contracts
// (#1613) and an empty market (#1617) on read, so the file does not get them;
// its schema advances and older builds refuse it. The state gets the seed of its
// career and nobody a year older (#1433). Of the copy, only the rules
// change: they get the early fade (#354), the chances of the plays (#1347), the
// drake effects (#911), the objectives (#893, #1254), how often a won lane kills
// (#540), what the gold weighs (#1926) and what the plays pay (#1301).

const dir = tempDir();

const read = (path: string) =>
	peek(path, (db) => ({
		state: db.prepare("SELECT state FROM state").get()?.state,
		content: db.prepare("SELECT json FROM content").get()?.json,
		facts: db.prepare("SELECT * FROM facts ORDER BY position").all(),
		schema: db.prepare("SELECT schema_version FROM meta").get()?.schema_version,
	}));

const createdSeed = (facts: readonly { readonly fact?: unknown }[]) =>
	JSON.parse(String(facts[0]?.fact)).seed;

it.each([15, 16])(
	"opens v%i at this schema without adding them to its state or content",
	(version) => {
		const path = writeFrozen(
			join(dir(), "career.sqlite"),
			`schema-v${version}.sql`,
		);
		const before = read(path);
		expect(before.schema).toBe(version);
		if (version === 15)
			expect(JSON.parse(String(before.state))).not.toHaveProperty("managers");
		const { players } = JSON.parse(String(before.content)).content;
		expect(players.length).toBeGreaterThan(0);
		for (const player of players)
			expect(player).not.toHaveProperty("personality");
		expect(JSON.parse(String(before.state))).not.toHaveProperty("contracts");
		expect(JSON.parse(String(before.state))).not.toHaveProperty("market");
		openCareer(path).close();
		expect(SCHEMA_VERSION).toBeGreaterThan(version);
		expect(read(path)).toEqual({
			...before,
			state: JSON.stringify({
				...JSON.parse(String(before.state)),
				seed: createdSeed(before.facts),
				development: [],
			}),
			content: withEmptyPeople(
				withPatchGold(
					withSideAndNoBaronPlays(
						withBaronAfterPick(
							withGoldWeights(
								withLaneKills(
									withObjectiveRules(
										withDrakeEffects(
											withPlayChances(withEarlyFade(String(before.content))),
										),
									),
								),
							),
						),
					),
				),
			),
			schema: SCHEMA_VERSION,
		});
	},
);
