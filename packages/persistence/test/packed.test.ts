import {
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	truncateSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	bytesSource,
	isPacked,
	pack,
	packCopy,
	readLabel,
	type Source,
	unpackCopy,
} from "../packed";
import { tempDir } from "./toy";

// #1452: a copy of a career is a gzip file with a label: the career's meta row
// and its size, which a list reads without unpacking anything. Whatever
// happens to the file, unpacking gives the bytes it was made from or says it
// is damaged.

const root = tempDir();
const packedPath = () => join(root(), "copy");
const plainPath = () => join(root(), "plain");
const meta = { game_date: "2026-02-01", ironman: 0, name: "Ñandú 龍" };

const packTo = (path: string, bytes: Uint8Array) =>
	pack(path, bytesSource(bytes), meta);

/** Bytes that gzip cannot fold, always the same. */
const noise = (length: number) => {
	const bytes = Buffer.alloc(length);
	for (let at = 0, x = 1; at < length; at++) {
		x = (x * 48_271) % 2_147_483_647;
		bytes[at] = x;
	}
	return bytes;
};

describe("a packed copy", () => {
	it("gives back the bytes it was made from, whatever they are", async () => {
		await fc.assert(
			fc.asyncProperty(fc.uint8Array({ maxLength: 4_096 }), async (bytes) => {
				await packTo(packedPath(), bytes);
				expect(isPacked(packedPath())).toBe(true);
				expect(await unpackCopy(packedPath(), plainPath())).toBe(true);
				expect(readFileSync(plainPath()).equals(bytes)).toBe(true);
			}),
			{ numRuns: 50 },
		);
	});

	it("goes through parts of any size and is a file any gzip tool reads", async () => {
		const bytes = noise(3 * 1024 * 1024 + 7);
		await packTo(packedPath(), bytes);
		expect(await unpackCopy(packedPath(), plainPath())).toBe(true);
		expect(readFileSync(plainPath()).equals(bytes)).toBe(true);
		expect(gunzipSync(readFileSync(packedPath())).equals(bytes)).toBe(true);
	});

	it("tells the meta and the size of its career", async () => {
		await packTo(packedPath(), noise(5_000));
		expect(readLabel(packedPath())).toEqual({ length: 5_000, meta });
	});

	it("is damaged wherever it is cut", async () => {
		await packTo(packedPath(), noise(2_000));
		const whole = readFileSync(packedPath());
		await fc.assert(
			fc.asyncProperty(
				fc.integer({ min: 2, max: whole.length - 1 }),
				async (cut) => {
					writeFileSync(packedPath(), whole.subarray(0, cut));
					expect(readLabel(packedPath())).toBeUndefined();
					expect(await unpackCopy(packedPath(), plainPath())).toBe(false);
				},
			),
			{ numRuns: 100 },
		);
	});

	it("never gives other bytes, whichever bit goes wrong", async () => {
		const bytes = noise(2_000);
		await packTo(packedPath(), bytes);
		const whole = readFileSync(packedPath());
		await fc.assert(
			fc.asyncProperty(
				fc.integer({ min: 2, max: whole.length - 1 }),
				fc.nat(7),
				async (at, bit) => {
					const broken = Buffer.from(whole);
					broken[at] = (broken[at] ?? 0) ^ (1 << bit);
					writeFileSync(packedPath(), broken);
					if (await unpackCopy(packedPath(), plainPath()))
						expect(readFileSync(plainPath()).equals(bytes)).toBe(true);
				},
			),
			{ numRuns: 200 },
		);
	});

	/** Where the career starts in a packed copy: after the label's member. */
	const careerAt = (whole: Buffer) =>
		whole.indexOf(Buffer.from([0x1f, 0x8b, 8, 0]));
	const flipped = (whole: Buffer, at: number, bit = 0) => {
		const broken = Buffer.from(whole);
		broken[at] = (broken[at] ?? 0) ^ (1 << bit);
		return broken;
	};

	it("still gives its career when only its label or its last bytes go wrong", async () => {
		const bytes = noise(2_000);
		await packTo(packedPath(), bytes);
		const whole = readFileSync(packedPath());
		await fc.assert(
			fc.asyncProperty(
				fc.oneof(
					fc.integer({ min: 2, max: careerAt(whole) - 1 }),
					fc.integer({ min: whole.length - 4, max: whole.length - 1 }),
				),
				fc.nat(7),
				async (at, bit) => {
					writeFileSync(packedPath(), flipped(whole, at, bit));
					expect(await unpackCopy(packedPath(), plainPath())).toBe(true);
					expect(readFileSync(plainPath()).equals(bytes)).toBe(true);
				},
			),
			{ numRuns: 200 },
		);
	});

	it("does not trust a label with a changed digit", async () => {
		await packTo(packedPath(), noise(100));
		const whole = readFileSync(packedPath());
		const digit = whole.indexOf('"ironman":0') + '"ironman":'.length;
		writeFileSync(packedPath(), flipped(whole, digit));
		expect(readFileSync(packedPath()).includes('"ironman":1')).toBe(true);
		expect(readLabel(packedPath())).toBeUndefined();
	});

	it("writes no more than its label says", async () => {
		await packTo(packedPath(), noise(100));
		const packed = readFileSync(packedPath());
		const career = gzipSync(noise(100), { level: 1 });
		// A much larger file between its label and its end, which fit.
		const huge = gzipSync(Buffer.alloc(64 * 1024 * 1024), { level: 1 });
		const label = packed.subarray(0, packed.length - career.length);
		writeFileSync(packedPath(), Buffer.concat([label, huge, career]));
		expect(readLabel(packedPath())?.length).toBe(100);
		expect(await unpackCopy(packedPath(), plainPath())).toBe(false);
		expect(statSync(plainPath()).size).toBeLessThanOrEqual(100);
	});

	it("gives what a gzip file with no label holds, which its reader checks", async () => {
		writeFileSync(packedPath(), gzipSync("a career"));
		expect(isPacked(packedPath())).toBe(true);
		expect(readLabel(packedPath())).toBeUndefined();
		expect(await unpackCopy(packedPath(), plainPath())).toBe(true);
		expect(readFileSync(plainPath(), "utf8")).toBe("a career");
	});
});

describe("packing checks what it wrote against its source", () => {
	const refused = (source: Source) =>
		expect(pack(packedPath(), source, meta)).rejects.toMatchObject({
			code: "EIO",
		});

	it("refuses other bytes of the same length", async () => {
		const reads = [Buffer.from("career"), Buffer.from("carEer")];
		await refused({
			length: 6,
			read: () => reads.shift() ?? Buffer.alloc(6),
		});
		expect(reads).toEqual([]);
	});

	it("refuses fewer bytes than the source has", async () => {
		await refused({
			length: 6,
			read: (_at, length) => Buffer.from("care").subarray(0, length),
		});
	});
});

describe("a plain copy", () => {
	it("is copied as it is", async () => {
		writeFileSync(packedPath(), "SQLite format 3");
		expect(isPacked(packedPath())).toBe(false);
		expect(await unpackCopy(packedPath(), plainPath())).toBe(true);
		expect(readFileSync(plainPath(), "utf8")).toBe("SQLite format 3");
	});

	/** A career file with only a meta. */
	const career = (gameDate: string) => {
		rmSync(packedPath(), { force: true });
		const db = new DatabaseSync(packedPath());
		db.exec(
			`CREATE TABLE meta (id, game_date);
			INSERT INTO meta VALUES (1, '${gameDate}')`,
		);
		db.close();
		return readFileSync(packedPath());
	};

	it("is packed in its place, with the time it was written", async () => {
		const bytes = career("2026-02-01");
		const time = new Date("2026-11-20T10:00:00.000Z");
		utimesSync(packedPath(), time, time);
		await packCopy(packedPath());
		expect(isPacked(packedPath())).toBe(true);
		expect(statSync(packedPath()).mtime).toEqual(time);
		expect(gunzipSync(readFileSync(packedPath())).equals(bytes)).toBe(true);
	});

	it("is left to a newer one that takes its place meanwhile", async () => {
		career("2026-02-01");
		const packing = packCopy(packedPath());
		const newer = career("2026-03-01");
		await packing;
		expect(readFileSync(packedPath()).equals(newer)).toBe(true);
	});

	it("is not packed twice, and one that is gone is no failure", async () => {
		career("2026-02-01");
		await packCopy(packedPath());
		const { ino } = statSync(packedPath());
		await packCopy(packedPath());
		expect(statSync(packedPath()).ino).toBe(ino);
		await packCopy(join(root(), "gone"));
	});

	it("may go while it is being packed", async () => {
		career("2026-02-01");
		const packing = packCopy(packedPath());
		rmSync(packedPath());
		await packing;
		expect(readdirSync(root())).toEqual([]);
	});

	it("stays when it cannot be read as a career", async () => {
		career("2026-02-01");
		truncateSync(packedPath(), 100);
		const before = readFileSync(packedPath());
		await expect(packCopy(packedPath())).rejects.toThrow();
		expect(readFileSync(packedPath()).equals(before)).toBe(true);
	});
});
