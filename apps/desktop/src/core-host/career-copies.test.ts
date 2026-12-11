import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { careerViews } from "@rift-legends/contracts";
import { describe, expect, it, vi } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	forge,
	player,
} from "./career.fixtures";

// #1367: a monthly copy that fails (full disk, no permission) went only to
// the log, and the player believed there were copies. `career.copyStatus`
// says whether one is being written and why the last one failed; Inicio
// shows it. The career goes on saving meanwhile.

const hosts = careerFolder();

/** A closed career whose file says it was last saved in December 2025. */
const lastSavedInDecember = () => {
	const core = hosts.host();
	const id = careerId(client(core).send("career.create", forge));
	core.close();
	const db = new DatabaseSync(join(hosts.folder(), `${id}.sqlite`));
	db.exec("UPDATE meta SET game_date = '2025-12-31'");
	db.close();
	return id;
};

describe("a monthly copy that fails (#1367)", () => {
	it("is nothing to tell before a career is open", () => {
		const game = client(hosts.host());
		expect(game.query("career.copyStatus", {})).toEqual({
			copying: false,
			failed: null,
		});
	});

	// Windows has no read-only folders, and root writes anywhere.
	it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
		"a monthly copy that fails tells the player why, and the career goes on",
		async () => {
			const id = lastSavedInDecember();
			const backups = join(hosts.folder(), "backups", id);
			mkdirSync(backups, { recursive: true });
			chmodSync(backups, 0o555);
			try {
				const game = client(hosts.host());
				expect(game.attempt("career.load", { id }).ok).toBe(true);
				expect(game.query("career.copyStatus", {})).toEqual({
					copying: false,
					failed: null,
				});

				// The first save of January starts the copy of the month.
				const { step } = player(forge.team);
				step(game);
				await vi.waitFor(() =>
					expect(game.query("career.copyStatus", {}).copying).toBe(false),
				);

				expect(
					careerViews.copyStatus.parse(game.query("career.copyStatus", {})),
				).toEqual({ copying: false, failed: "read-only" });
				const before = game.position();
				expect(step(game)).not.toBeNull();
				expect(game.position()).toBeGreaterThan(before);
			} finally {
				chmodSync(backups, 0o755);
			}
		},
	);
});
