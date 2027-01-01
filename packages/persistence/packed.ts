import {
	closeSync,
	openSync,
	readSync,
	type Stats,
	statSync,
	utimesSync,
} from "node:fs";
import { type FileHandle, open } from "node:fs/promises";
import { crc32 } from "node:zlib";
import { z } from "zod";
import { finish, retryingBusy, withTemporary } from "./atomic";
import { CHUNK, inflated, isBadGzip, isGzip, packed, unpacked } from "./gzip";
import { type MetaRow, metaRowOf, readCareer } from "./meta";
import { copyAhead } from "./read-ahead";

// #1452: the copies of a career are gzip files. The first member is empty and
// its header carries a label, the career's meta row and size, so a list reads
// no more than that; the second is the career's SQLite. Any gzip tool unpacks
// it. The name says nothing of the format, which is read from the file: the
// copies of earlier builds are plain SQLite under the same names.

/** Level 1, the fastest: 6 saves less than a quarter more. */
const LEVEL = 1;

/** What is written before the disk syncs it (#1200). */
const SYNCED = 1024 * 1024;

/** The bytes a copy is made from, read a part at a time. */
export interface Source {
	readonly length: number;
	read(at: number, length: number): Uint8Array;
}

export const bytesSource = (bytes: Uint8Array): Source => ({
	length: bytes.byteLength,
	read: (at, length) => bytes.subarray(at, at + length),
});

const readAt = (path: string, at: number, length: number) => {
	const file = openSync(path, "r");
	try {
		const bytes = Buffer.allocUnsafe(length);
		let read = 0;
		while (read < length) {
			const more = readSync(file, bytes, read, length - read, at + read);
			if (more === 0) break;
			read += more;
		}
		return bytes.subarray(0, read);
	} finally {
		closeSync(file);
	}
};

/**
 * The file is open only while each part is read: Windows lets nothing take the
 * place of an open file, nor move its folder.
 */
const fileSource = (path: string): Source => ({
	length: statSync(path).size,
	read: (at, length) => retryingBusy(() => readAt(path, at, length)),
});

function* partsOf(source: Source) {
	for (let at = 0; at < source.length; at += CHUNK)
		yield source.read(at, Math.min(CHUNK, source.length - at));
}

const labelSchema = z.strictObject({
	/** The bytes of the career once unpacked. */
	length: z.int().min(0),
	meta: z.record(z.string(), z.unknown()),
});
type Label = z.infer<typeof labelSchema>;

// RFC 1952: a header with an extra field, which holds one subfield, "RL", and
// a checksum of the header; then an empty deflate block, its CRC and size.
const FIXED = Buffer.from([0x1f, 0x8b, 8, 0b110, 0, 0, 0, 0, 0, 0xff]);
const SUBFIELD = Buffer.from("RL");
const EMPTY = Buffer.from([3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
/** The fixed bytes, the length of the extra field and its subfield's head. */
const HEAD = FIXED.length + 2 + SUBFIELD.length + 2;
const MAX_HEADER = HEAD + 0xffff + 2;

/** What the member of the career starts with, before its level and system. */
const CAREER = Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0]);
const CAREER_HEADER = CAREER.length + 2;
/** What a member ends with: the CRC and the size of what it holds. */
const END = 8;

const uint16 = (value: number) => {
	const bytes = Buffer.alloc(2);
	bytes.writeUInt16LE(value);
	return bytes;
};
const checksum = (header: Uint8Array) => crc32(header) & 0xffff;

const labelMember = (label: Label) => {
	const text = Buffer.from(JSON.stringify(label));
	const header = Buffer.concat([
		FIXED,
		uint16(SUBFIELD.length + 2 + text.length),
		SUBFIELD,
		uint16(text.length),
		text,
	]);
	return Buffer.concat([header, uint16(checksum(header)), EMPTY]);
};

/** The label in the first bytes of a file, if they are as they were written. */
const parseLabel = (start: Buffer): Label | undefined => {
	if (start.length < HEAD || !start.subarray(0, FIXED.length).equals(FIXED))
		return undefined;
	const end = HEAD + start.readUInt16LE(HEAD - 2);
	if (start.length < end + 2) return undefined;
	const header = start.subarray(0, end);
	if (start.readUInt16LE(end) !== checksum(header)) return undefined;
	try {
		return labelSchema.safeParse(JSON.parse(header.toString("utf8", HEAD)))
			.data;
	} catch {
		return undefined;
	}
};

/** Whether the copy at `path` is compressed, whole or not. */
export const isPacked = (path: string) => isGzip(readAt(path, 0, 2));

/**
 * The label of a compressed copy, or nothing if it cannot be trusted: gzip
 * ends with the size of what it holds, so one cut short is known without
 * unpacking it. The career may still be whole: `unpackCopy` tells.
 */
export const readLabel = (path: string): Label | undefined => {
	const label = parseLabel(readAt(path, 0, MAX_HEADER));
	if (!label) return undefined;
	const end = readAt(path, Math.max(0, statSync(path).size - 4), 4);
	return end.length === 4 && end.readUInt32LE() === label.length % 2 ** 32
		? label
		: undefined;
};

const writeAll = async (file: FileHandle, bytes: Uint8Array) => {
	for (let done = 0; done < bytes.byteLength; ) {
		const { bytesWritten } = await file.write(bytes, done);
		done += bytesWritten;
	}
};

/** Whether the compressed copy at `path` gives back `source`, byte by byte. */
const givesBack = async (path: string, source: Source) => {
	let at = 0;
	try {
		for await (const chunk of unpacked(partsOf(fileSource(path)))) {
			if (!Buffer.from(source.read(at, chunk.length)).equals(chunk))
				return false;
			at += chunk.length;
		}
	} catch (error) {
		if (isBadGzip(error)) return false;
		throw error;
	}
	return at === source.length;
};

/**
 * Writes `source`, the career whose meta row is `meta`, compressed to `to`.
 * Each MB is synced before the next, so the saves of an open career do not
 * wait behind the whole copy (#1200). It throws, as a failure of the disk,
 * unless what it wrote gives back the source.
 */
export async function pack(to: string, source: Source, meta: MetaRow) {
	const file = await open(to, "w");
	let unsynced = 0;
	try {
		await writeAll(file, labelMember({ length: source.length, meta }));
		for await (const chunk of packed(partsOf(source), LEVEL)) {
			await writeAll(file, chunk);
			unsynced += chunk.length;
			if (unsynced < SYNCED) continue;
			await file.datasync();
			unsynced = 0;
		}
	} finally {
		await file.close();
	}
	if (!(await givesBack(to, source)))
		throw Object.assign(new Error(`${to} does not give back the career`), {
			code: "EIO",
		});
}

/**
 * Unpacks the career into `to`, at most the size the label says, or the end of
 * the file without one; false if its CRC does not match. So a copy whose label
 * or size went wrong still gives its career.
 */
const unpack = async (from: string, to: string) => {
	const source = fileSource(from);
	const start = source.read(0, MAX_HEADER + EMPTY.length + CAREER_HEADER);
	const found = Buffer.from(start).indexOf(CAREER);
	const end = source.length - END;
	const at = found + CAREER_HEADER;
	if (found < 0 || at > end) return false;
	const ending = Buffer.from(source.read(end, END));
	const limit =
		parseLabel(Buffer.from(start))?.length ?? ending.readUInt32LE(4);
	const file = await open(to, "w");
	let total = 0;
	let check = 0;
	try {
		const career: Source = {
			length: end - at,
			read: (from, length) => source.read(at + from, length),
		};
		for await (const chunk of inflated(partsOf(career))) {
			total += chunk.length;
			if (total > limit) return false;
			check = crc32(chunk, check);
			await writeAll(file, chunk);
		}
	} catch (error) {
		if (isBadGzip(error)) return false;
		throw error;
	} finally {
		await file.close();
	}
	return check === ending.readUInt32LE(0);
};

/**
 * Writes the career that the copy at `from` holds to `to`, compressed or not.
 * False if a compressed one is damaged; what a plain one holds, and whether
 * either is a career, is for the reader of `to` to check.
 */
export async function unpackCopy(from: string, to: string) {
	if (isPacked(from)) return unpack(from, to);
	copyAhead(from, to);
	return true;
}

type FileId = Pick<Stats, "size" | "mtimeMs" | "ino">;
export const isSameFile = (a: FileId, b: FileId) =>
	a.size === b.size && a.mtimeMs === b.mtimeMs && a.ino === b.ino;

/**
 * Compresses the plain copy at `path` in its place, with the time it was
 * written. If it fails, the plain copy stays; if another copy takes its place
 * meanwhile, or it goes, there is nothing left to do.
 */
export async function packCopy(path: string) {
	const found = statSync(path, { throwIfNoEntry: false });
	if (!found?.isFile() || isPacked(path)) return;
	const isThere = () => {
		const now = statSync(path, { throwIfNoEntry: false });
		return now !== undefined && isSameFile(now, found);
	};
	try {
		const meta = readCareer(path, metaRowOf) ?? {};
		await withTemporary(path, async (temporary) => {
			await pack(temporary, fileSource(path), meta);
			utimesSync(temporary, found.atime, found.mtime);
			// Nothing runs between the check and the rename: both are synchronous.
			if (isThere()) finish(temporary, path);
		});
	} catch (error) {
		if (isThere()) throw error;
	}
}
