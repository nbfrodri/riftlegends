import {
	chmodSync,
	copyFileSync,
	existsSync,
	readdirSync,
	readFileSync,
	statSync,
	truncateSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type Session, SIM_VERSION } from "@rift-legends/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type CareerFile,
	careerLibrary,
	persistCommand,
	saveFailure,
} from "../index";
import { isPacked } from "../packed";
import {
	add,
	firstCareer,
	label,
	storedFacts,
	type Toy,
	tempDir,
	toy,
	unpackInPlace,
} from "./toy";

// #1452: the copies of a career are kept compressed. Those of earlier builds
// are plain SQLite and go on being listed, checked and restored, also mixed
// with the new ones. A copy is only published once it gives back the career.

const disk = vi.hoisted(() => ({
	/** Set by a test: changes the bytes a file really gets. */
	corrupt: undefined as ((bytes: Uint8Array) => Uint8Array) | undefined,
	/** Set by a test: every write to a file whose path it takes fails. */
	full: undefined as ((path: string) => boolean) | undefined,
	/** Set by `hold`: a file opened from now on tells it and waits. */
	held: undefined as (() => Promise<void>) | undefined,
	/** Set by a test: times another program holds a temporary being read. */
	locked: 0,
}));

vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return {
		...fs,
		openSync: (...args: Parameters<typeof fs.openSync>) => {
			const reads = args[1] === "r" && String(args[0]).endsWith(".tmp");
			if (reads && disk.locked > 0) {
				disk.locked--;
				throw Object.assign(new Error("locked"), { code: "EBUSY" });
			}
			return fs.openSync(...args);
		},
	};
});

vi.mock("node:fs/promises", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...fs,
		open: async (...args: Parameters<typeof fs.open>) => {
			const file = await fs.open(...args);
			await disk.held?.();
			const write = file.write.bind(file) as (
				bytes: Uint8Array,
				...rest: unknown[]
			) => unknown;
			return Object.assign(file, {
				write: (bytes: Uint8Array, ...rest: unknown[]) => {
					if (disk.full?.(String(args[0])))
						throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
					return write(disk.corrupt?.(bytes) ?? bytes, ...rest);
				},
			});
		},
	};
});

afterEach(() => {
	disk.corrupt = undefined;
	disk.full = undefined;
	disk.held = undefined;
	disk.locked = 0;
});

const deferred = () => {
	let resolve = () => {};
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve };
};

/** Holds the next file opened: `reached` once it is, until `release`. */
const hold = () => {
	const start = deferred();
	const end = deferred();
	disk.held = () => {
		start.resolve();
		return end.promise;
	};
	return {
		reached: start.promise,
		release: () => {
			disk.held = undefined;
			end.resolve();
		},
	};
};
const turn = () => new Promise((resolve) => setImmediate(resolve));

const root = tempDir();
const folder = () => join(root(), "careers");
const file = () => join(folder(), "c1.sqlite");
const copyFile = (copy: string) =>
	join(folder(), "backups", "c1", `${copy}.sqlite`);

/** A new career, open, whose months are played with `month`. */
const career = (ironman = false) => {
	const errors: unknown[] = [];
	const careers = careerLibrary(folder(), undefined, (e) => errors.push(e));
	const { session: first, career } = firstCareer();
	const store = careers.create("c1", {
		...career,
		label: { ...label, ironman },
	});
	let session: Session<Toy> = first;
	const month = async (gameDate: string, into: CareerFile = store) => {
		session = persistCommand(
			into,
			toy.handle,
			session,
			add(session, 1),
			(state) => ({ state: JSON.stringify(state), gameDate }),
		).session;
		await into.backedUp();
		return storedFacts(file());
	};
	return { careers, store, month, errors };
};

const namesOf = async (careers: ReturnType<typeof career>["careers"]) =>
	(await careers.backups("c1")).map(({ copy }) => copy).sort();

const damageCareer = () => {
	const db = new DatabaseSync(file());
	db.exec("DELETE FROM facts WHERE position = 0");
	db.close();
};

describe("the copies are compressed (#1452)", () => {
	it("keeps each month compressed, under the name it had", async () => {
		const { careers, store, month } = career();
		const facts = await month("2026-02-01");
		store.close();
		expect(isPacked(copyFile("month-2026-02"))).toBe(true);
		expect(statSync(copyFile("month-2026-02")).size).toBeLessThan(
			statSync(file()).size / 2,
		);
		expect(storedFacts(copyFile("month-2026-02"))).toEqual(facts);
		expect(await careers.backups("c1")).toEqual([
			expect.objectContaining({
				copy: "month-2026-02",
				gameDate: "2026-02-01",
			}),
		]);
	});

	it("restores a compressed copy and compresses the career it replaced", async () => {
		const { careers, store, month } = career();
		const february = await month("2026-02-01");
		const later = await month("2026-02-10");
		store.close();
		await careers.restore("c1", "month-2026-02");
		expect(storedFacts(file())).toEqual(february);
		// The undo is there at once; packing it is not waited for.
		expect(storedFacts(copyFile("safety"))).toEqual(later);
		await careers.settled();
		expect(isPacked(copyFile("safety"))).toBe(true);
		await careers.restore("c1", "safety");
		expect(storedFacts(file())).toEqual(later);
		await careers.settled();
	});

	it("compresses the copy of a career it upgrades", async () => {
		const { careers, store } = career();
		store.close();
		const db = new DatabaseSync(file());
		db.exec(`UPDATE meta SET sim_version = ${SIM_VERSION - 1}`);
		db.close();
		careers.open("c1").close();
		expect(existsSync(copyFile("safety-migrate"))).toBe(true);
		await careers.settled();
		expect(isPacked(copyFile("safety-migrate"))).toBe(true);
	});

	it("compresses at the next opening a safety copy left plain", async () => {
		const { careers, store, month } = career();
		const facts = await month("2026-02-01");
		store.close();
		for (const copy of ["safety", "safety-migrate"])
			copyFileSync(file(), copyFile(copy));
		careers.open("c1").close();
		await careers.settled();
		for (const copy of ["safety", "safety-migrate"]) {
			expect(isPacked(copyFile(copy))).toBe(true);
			expect(storedFacts(copyFile(copy))).toEqual(facts);
		}
	});

	it("keeps a month another program locks for a moment while it is checked", async () => {
		const { store, month, errors } = career();
		disk.locked = 2;
		await month("2026-02-01");
		store.close();
		expect(disk.locked).toBe(0);
		expect(errors).toEqual([]);
		expect(isPacked(copyFile("month-2026-02"))).toBe(true);
	});

	it("lists, restores and replaces plain copies of earlier builds among them", async () => {
		const { careers, store, month } = career();
		const february = await month("2026-02-01");
		await month("2026-03-01");
		await month("2026-04-01");
		unpackInPlace(copyFile("month-2026-02"));
		unpackInPlace(copyFile("month-2026-03"));
		expect(await namesOf(careers)).toEqual([
			"month-2026-02",
			"month-2026-03",
			"month-2026-04",
		]);
		await month("2026-05-01");
		// Unpacking them made them the last written: April goes.
		expect(await namesOf(careers)).toEqual([
			"month-2026-02",
			"month-2026-03",
			"month-2026-05",
		]);
		store.close();
		await careers.restore("c1", "month-2026-02");
		expect(storedFacts(file())).toEqual(february);
		await careers.settled();
	});
});

describe("a copy that does not give back the career", () => {
	const flipLast = (bytes: Uint8Array) => {
		const broken = Uint8Array.from(bytes);
		broken[broken.length - 1] = (broken.at(-1) ?? 0) ^ 1;
		return broken;
	};

	it("replaces no other, and the player is told", async () => {
		const { store, month, errors } = career();
		await month("2026-02-01");
		const before = readFileSync(copyFile("month-2026-02"));
		// A restore can bring the same month again.
		await month("2026-01-10");
		const months = readdirSync(join(folder(), "backups", "c1"));
		disk.corrupt = flipLast;
		await month("2026-02-02");
		expect(errors).toHaveLength(1);
		expect(store.copyStatus()).toEqual({
			copying: false,
			failed: "disk-error",
		});
		store.close();
		expect(readFileSync(copyFile("month-2026-02")).equals(before)).toBe(true);
		expect(readdirSync(join(folder(), "backups", "c1"))).toEqual(months);
	});

	it("leaves the plain safety copy as it was", async () => {
		const { careers, store, month, errors } = career();
		await month("2026-02-01");
		unpackInPlace(copyFile("month-2026-02"));
		const later = await month("2026-02-10");
		store.close();
		disk.corrupt = flipLast;
		await careers.restore("c1", "month-2026-02");
		await careers.settled();
		expect(errors).toHaveLength(1);
		expect(isPacked(copyFile("safety"))).toBe(false);
		expect(storedFacts(copyFile("safety"))).toEqual(later);
	});
});

describe("a damaged compressed copy", () => {
	it("is no copy once it is cut short", async () => {
		const { careers, store, month } = career();
		await month("2026-02-01");
		await month("2026-03-01");
		store.close();
		const copy = copyFile("month-2026-03");
		truncateSync(copy, statSync(copy).size - 100);
		expect(await namesOf(careers)).toEqual(["month-2026-02"]);
		await expect(careers.restore("c1", "month-2026-03")).rejects.toThrow(
			"unknown-backup",
		);
	});

	describe.each([
		["label", 40],
		["last bytes", -2],
	])("only in its %s", (_part, at) => {
		const breakLabel = (copy: string) => {
			const bytes = readFileSync(copyFile(copy));
			const index = at < 0 ? bytes.length + at : at;
			bytes[index] = (bytes[index] ?? 0) ^ 4;
			writeFileSync(copyFile(copy), bytes);
		};

		it("is still offered for a career that is lost, and restores it", async () => {
			const { careers, store, month } = career();
			const facts = await month("2026-02-01");
			store.close();
			breakLabel("month-2026-02");
			writeFileSync(file(), "garbage".repeat(1_000));
			expect(careers.list()).toEqual([
				expect.objectContaining({ status: "damaged", copies: 1 }),
			]);
			expect(await careers.backups("c1")).toEqual([
				expect.objectContaining({
					copy: "month-2026-02",
					gameDate: "2026-02-01",
				}),
			]);
			await careers.restore("c1", "month-2026-02");
			expect(storedFacts(file())).toEqual(facts);
		});

		it("still tells an ironman career, which restores only its last", async () => {
			const { careers, store, month } = career(true);
			await month("2026-02-01");
			await month("2026-03-01");
			store.close();
			for (const copy of ["month-2026-02", "month-2026-03"]) breakLabel(copy);
			writeFileSync(file(), "garbage".repeat(1_000));
			expect(await namesOf(careers)).toEqual(["month-2026-03"]);
			await expect(careers.restore("c1", "month-2026-02")).rejects.toThrow(
				"ironman",
			);
		});
	});

	/** Breaks the middle of a copy, which its label does not tell. */
	const breakCopy = (copy: string) => {
		const bytes = readFileSync(copyFile(copy));
		bytes.fill(0xff, bytes.length - 300, bytes.length - 200);
		writeFileSync(copyFile(copy), bytes);
	};

	it("is refused when it is restored, and the career stays", async () => {
		const { careers, store, month } = career();
		await month("2026-02-01");
		const later = await month("2026-02-10");
		store.close();
		breakCopy("month-2026-02");
		await expect(careers.restore("c1", "month-2026-02")).rejects.toThrow(
			"unknown-backup",
		);
		expect(storedFacts(file())).toEqual(later);
		expect(readdirSync(folder()).sort()).toEqual(["backups", "c1.sqlite"]);
		expect(existsSync(copyFile("safety"))).toBe(false);
	});

	it("is not the last valid one of a damaged ironman career", async () => {
		const { careers, store, month } = career(true);
		const february = await month("2026-02-01");
		await month("2026-03-01");
		store.close();
		breakCopy("month-2026-03");
		damageCareer();
		expect(await namesOf(careers)).toEqual(["month-2026-02"]);
		await careers.restore("c1", "month-2026-02");
		expect(storedFacts(file())).toEqual(february);
	});
});

describe.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
	"a compressed copy the disk does not let read",
	() => {
		it("is not taken for a damaged one, so no older one is offered", async () => {
			const { careers, store, month } = career(true);
			await month("2026-02-01");
			await month("2026-03-01");
			store.close();
			damageCareer();
			chmodSync(copyFile("month-2026-03"), 0);
			await expect(careers.backups("c1")).rejects.toMatchObject({
				code: "EACCES",
			});
			expect(careers.list()).toHaveLength(1);
			chmodSync(copyFile("month-2026-03"), 0o600);
			expect(await namesOf(careers)).toEqual(["month-2026-03"]);
		});
	},
);

describe("restoring a compressed copy", () => {
	const played = async () => {
		const played = career();
		await played.month("2026-02-01");
		const later = await played.month("2026-02-10");
		played.store.close();
		return { ...played, later };
	};

	it("loses nothing when the disk fills up while it unpacks", async () => {
		const { careers, later } = await played();
		disk.full = (path) => path.endsWith(".tmp");
		const failure = await careers
			.restore("c1", "month-2026-02")
			.catch((error: unknown) => error);
		expect(saveFailure(failure)).toBe("disk-full");
		expect(storedFacts(file())).toEqual(later);
		expect(readdirSync(folder()).sort()).toEqual(["backups", "c1.sqlite"]);
		disk.full = undefined;
		expect(await namesOf(careers)).toEqual(["month-2026-02"]);
	});

	it("keeps the career to itself until it ends", async () => {
		const { careers } = await played();
		const { reached, release } = hold();
		const restoring = careers.restore("c1", "month-2026-02");
		await reached;
		const removing = careers.remove("c1");
		const removed = expect(removing).rejects.toThrow("career-busy");
		expect(() => careers.open("c1")).toThrow("career-busy");
		// Listing the copies sweeps old temporaries, not the one in use.
		await careers.backups("c1");
		release();
		await Promise.all([restoring, removed]);
		careers.open("c1").close();
		await careers.settled();
	});

	it.each(["remove", "restore"] as const)(
		"%s waits for a copy still being packed",
		async (action) => {
			const { careers, later } = await played();
			copyFileSync(file(), copyFile("safety"));
			const { reached, release } = hold();
			careers.open("c1").close();
			await reached;
			const acting =
				action === "remove"
					? careers.remove("c1")
					: careers.restore("c1", "month-2026-02");
			await turn();
			expect(storedFacts(file())).toEqual(later);
			// Nobody has taken the career yet: the player can open it, and keeps it.
			const store = careers.open("c1");
			const refused = expect(acting).rejects.toThrow("career-busy");
			release();
			await refused;
			store.close();
			expect(storedFacts(file())).toEqual(later);
			await careers.settled();
		},
	);

	it("deletes compressed and plain copies with their career", async () => {
		const { careers } = await played();
		copyFileSync(file(), copyFile("safety"));
		await careers.remove("c1");
		expect(readdirSync(join(folder(), "backups"))).toEqual([]);
	});
});
