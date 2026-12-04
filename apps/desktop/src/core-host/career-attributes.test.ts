import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PLAYER_ATTRIBUTES } from "@rift-legends/contracts";
import { SIM_VERSION } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import {
	careerFolder,
	client,
	drafting,
	forge,
	player,
} from "./career.fixtures";

// Plan 34, N23 (#901): a career saved with twenty attributes per player, by a
// build with earlier rules, loads migrated to twenty-five and goes on with this
// build's rules after `career.upgraded`, even in the middle of the user's
// series. The frozen career is the one of `packages/persistence` (N22).

const FIXTURE = join(
	import.meta.dirname,
	"../../../../packages/persistence/test/fixtures/schema-v2.sql",
);

const { folder, host } = careerFolder();

/**
 * Puts the frozen career in the careers folder, saved with the rules before
 * this build's, as the release before plan 34 had. Returns its id and position.
 */
function frozenCareer() {
	const loose = new DatabaseSync(":memory:");
	loose.exec(readFileSync(FIXTURE, "utf8"));
	const { state } = loose.prepare("SELECT state FROM state").get() as {
		state: string;
	};
	loose.close();
	const { id } = JSON.parse(state) as { id: string };

	const db = new DatabaseSync(join(folder(), `${id}.sqlite`));
	try {
		db.exec(readFileSync(FIXTURE, "utf8"));
		const saved = db.prepare("SELECT state, position FROM state").get() as {
			state: string;
			position: number;
		};
		const career = JSON.parse(saved.state);
		career.versions.sim = SIM_VERSION - 1;
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(career));
		db.prepare("UPDATE meta SET sim_version = ?").run(SIM_VERSION - 1);
		return { id, position: saved.position };
	} finally {
		db.close();
	}
}

describe("a career saved with twenty attributes (N23)", () => {
	it("loads in the middle of the user's series and goes on after the upgrade", () => {
		const { id, position } = frozenCareer();
		const game = client(host({ packaged: false }));

		expect(game.attempt("career.load", { id })).toEqual({
			ok: true,
			position: position + 1,
			facts: [
				{
					type: "career.upgraded",
					position,
					fromSimVersion: SIM_VERSION - 1,
					simVersion: SIM_VERSION,
					gameVersion: "0.1.0-test",
				},
			],
		});
		expect(drafting(game)).toBe(true);

		// Its players have the twenty-five, the five new ones estimated.
		const { teams } = game.query("series.options", {}) as {
			teams: {
				players: { attributes: object; estimated?: string[] }[];
			}[];
		};
		const players = teams.flatMap((team) => team.players);
		expect(players.length).toBeGreaterThan(0);
		for (const { attributes, estimated } of players) {
			expect(Object.keys(attributes)).toEqual([...PLAYER_ATTRIBUTES]);
			expect(estimated).toEqual(expect.arrayContaining(["teamwork"]));
		}

		// The user's series ends and the season goes on to the next days.
		const play = player(forge.team);
		for (let step = 0; drafting(game); step++) {
			if (step > 200) throw new Error("The user's series never ended");
			play.step(game);
		}
		const after = game.position();
		for (let step = 0; step < 4; step++) play.step(game);
		expect(game.position()).toBeGreaterThan(after);
	});
});
