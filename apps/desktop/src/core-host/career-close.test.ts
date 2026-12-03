import { chmodSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { careerFolder, careerId, client, forge } from "./career.fixtures";

// Plan 28, G2 and G3 (#811): a career that cannot be written answers
// `save-failed` and stays as it was last saved; closing the core closes every
// career file after the commands sent before it. Real SQLite files.

const hosts = careerFolder();
const { folder, host } = hosts;

describe("a save that fails (G2)", () => {
	it.runIf(process.platform !== "win32")(
		"answers save-failed in a read-only folder, and the next attempt saves",
		() => {
			const game = client(host());
			chmodSync(folder(), 0o555);
			let failed: unknown;
			try {
				failed = game.attempt("career.create", forge);
			} finally {
				chmodSync(folder(), 0o755);
			}
			expect(failed).toEqual({
				ok: false,
				error: { code: "save-failed", params: { reason: "read-only" } },
			});
			expect(game.position()).toBe(0);
			expect(readdirSync(folder())).toEqual([]);

			const id = careerId(game.send("career.create", forge));
			// An open career keeps its WAL beside it (G3).
			expect(readdirSync(folder()).sort()).toEqual([
				`${id}.sqlite`,
				`${id}.sqlite-shm`,
				`${id}.sqlite-wal`,
			]);
		},
	);
});

describe("closing the core (G3)", () => {
	it("closes every career, checkpointed, after the commands sent before it", () => {
		const core = host();
		const game = client(core);
		const id = careerId(game.send("career.create", forge));
		const { day } = game.query("season.overview", {}) as { day: number };
		game.send("season.playDay", { day, maxSeries: 2 });
		expect(readdirSync(folder()).sort()).toEqual([
			`${id}.sqlite`,
			`${id}.sqlite-shm`,
			`${id}.sqlite-wal`,
		]);

		expect(core.receive({ id: 100, op: "close" })).toEqual({
			id: 100,
			result: { ok: true },
		});
		expect(readdirSync(folder())).toEqual([`${id}.sqlite`]);
		expect(game.attempt("season.playDay", { day, maxSeries: 2 })).toMatchObject(
			{ ok: false, error: { code: "unknown-session" } },
		);

		const reopened = client(host({ packaged: false }));
		expect(reopened.attempt("career.load", { id })).toEqual({
			ok: true,
			position: game.position(),
			facts: [],
		});
	});
});
