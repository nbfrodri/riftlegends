import { pipeline, Readable, type Transform } from "node:stream";
import { createGunzip, createGzip, createInflateRaw } from "node:zlib";

// Gzip a chunk at a time, for the copies of a career (#1452) and the exported
// file (#981). `node:zlib` works off the thread that asks.

/** What is read, and unpacked, at a time. */
export const CHUNK = 256 * 1024;

/** The two bytes a gzip file starts with. */
const MAGIC = [0x1f, 0x8b];
export const isGzip = (start: Uint8Array) =>
	MAGIC.every((byte, i) => start[i] === byte);

/** What a bad gzip file makes `node:zlib` throw. */
export const isBadGzip = (error: unknown) =>
	error instanceof Error &&
	"code" in error &&
	String(error.code).startsWith("Z_");

/** `chunks`, each read once the last is taken; its reader gets their errors. */
const through = (
	chunks: Iterable<Uint8Array>,
	zlib: Transform,
): AsyncIterable<Uint8Array> =>
	pipeline(Readable.from(chunks, { highWaterMark: 1 }), zlib, () => {});

export const packed = (chunks: Iterable<Uint8Array>, level: number) =>
	through(chunks, createGzip({ level, chunkSize: CHUNK }));

export const unpacked = (chunks: Iterable<Uint8Array>) =>
	through(chunks, createGunzip({ chunkSize: CHUNK }));

/** As `unpacked`, for what is between the header and the end of a member. */
export const inflated = (chunks: Iterable<Uint8Array>) =>
	through(chunks, createInflateRaw({ chunkSize: CHUNK }));
