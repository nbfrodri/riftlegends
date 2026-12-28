import { describe, expect, it } from "vitest";
import { careerFolder, careerId, client, forge } from "./career.fixtures";

// Plan 14 §6, Y1 (#1103): `career.trajectory` is answered by the host from
// the trajectory projection the career file keeps.

const { host } = careerFolder();

describe("career.trajectory (Y1)", () => {
	it("is null before the career", () => {
		expect(client(host()).ask("career.trajectory", {})).toEqual({
			ok: true,
			view: null,
		});
	});

	it("gives the club of the first season, the same after reopening", () => {
		const game = client(host());
		const id = careerId(game.send("career.create", forge));
		const answer = game.ask("career.trajectory", {});
		expect(answer).toMatchObject({
			ok: true,
			view: {
				stints: [
					{
						team: forge.team,
						from: null,
						to: null,
						sacked: null,
						trophies: [],
						objectives: { met: 0, missed: 0 },
					},
				],
			},
		});
		const reopened = client(host({ packaged: false }));
		reopened.send("career.load", { id });
		expect(reopened.ask("career.trajectory", {})).toEqual(answer);
	});

	it("rejects parameters", () => {
		const game = client(host());
		careerId(game.send("career.create", forge));
		expect(game.ask("career.trajectory", { team: "x" })).toMatchObject({
			ok: false,
			error: { code: "invalid-command" },
		});
	});
});
