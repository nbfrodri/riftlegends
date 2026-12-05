import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { careerLibrary } from "../index";
import { firstCareer, label, tempDir } from "./toy";

// #967: creating a career must leave it complete or absent. A process killed
// while it creates a career leaves on disk what the last COMMIT wrote; here
// each "crash" is a copy of the careers folder taken just before the library
// opens a new connection, which is the only point where a second write could
// begin. Every copy must list no career or the whole one.

const crash = vi.hoisted(() => ({
	/** The folder to copy, while a career is being created. */
	folder: undefined as string | undefined,
	copies: [] as string[],
	into: "",
}));

vi.mock("node:sqlite", async (importOriginal) => {
	const sqlite = await importOriginal<typeof import("node:sqlite")>();
	const { copyFileSync, existsSync, mkdirSync } = await import("node:fs");
	const { join } = await import("node:path");
	class DatabaseSync extends sqlite.DatabaseSync {
		constructor(...args: ConstructorParameters<typeof sqlite.DatabaseSync>) {
			if (crash.folder) {
				const to = join(crash.into, String(crash.copies.length));
				mkdirSync(to, { recursive: true });
				for (const suffix of ["", "-wal", "-shm"]) {
					const from = join(crash.folder, `crash.sqlite${suffix}`);
					if (existsSync(from))
						copyFileSync(from, join(to, `crash.sqlite${suffix}`));
				}
				crash.copies.push(to);
			}
			super(...args);
		}
	}
	return { ...sqlite, DatabaseSync };
});

const root = tempDir();

describe("creating a career (#967)", () => {
	it("leaves the career complete or absent wherever the process dies", () => {
		const folder = join(root(), "careers");
		mkdirSync(folder);
		crash.into = join(root(), "crashes");
		crash.copies = [];
		const ironman = { ...label, name: "Ironman run", ironman: true };
		const { career } = firstCareer();
		crash.folder = folder;
		try {
			careerLibrary(folder)
				.create("crash", { ...career, label: ironman })
				.close();
		} finally {
			crash.folder = undefined;
		}
		// The end of the create is one more point where the process can die.
		const end = join(crash.into, "end");
		mkdirSync(end);
		copyFileSync(join(folder, "crash.sqlite"), join(end, "crash.sqlite"));

		expect(crash.copies.length).toBeGreaterThan(0);
		for (const copy of [...crash.copies, end]) {
			const listed = careerLibrary(copy).list();
			if (!existsSync(join(copy, "crash.sqlite"))) {
				expect(listed).toEqual([]);
				continue;
			}
			expect(listed).toEqual([
				expect.objectContaining({
					id: "crash",
					status: "ok",
					name: "Ironman run",
					ironman: true,
					team: label.team,
					contentLabel: label.contentLabel,
				}),
			]);
		}
	});
});
