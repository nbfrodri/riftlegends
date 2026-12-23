import { createHash } from "node:crypto";
import { join } from "node:path";
import { vi } from "vitest";

// #975: a process killed at any point leaves on disk what its last write put
// there, and nothing else. The tests that model a crash (`crash.test.ts`,
// `crash-migrate.test.ts`) hook every write of the persistence code, a
// statement of SQLite or a file operation, and copy the folder just before it
// runs. Each copy, an image, is the disk of a process killed there: the main
// file and its `-wal`, with no `-shm`, as the next start finds them.

/** The real `node:fs`: the hooks wrap the mocked module, never this. */
const fs = await vi.importActual<typeof import("node:fs")>("node:fs");

export interface Image<W> {
	readonly dir: string;
	/** What the model allowed at that point, for the checks to compare. */
	readonly want: W;
}

const state = {
	root: undefined as string | undefined,
	into: "",
	want: (() => undefined) as () => unknown,
	images: [] as Image<unknown>[],
};

/** Starts copying `root` before every write, as `want` says at that point. */
export function arm<W>(root: string, into: string, want: () => W) {
	state.root = root;
	state.into = into;
	state.want = want;
	state.images = [];
}

/** Stops copying and returns the images taken since `arm`. */
export function disarm<W>(): Image<W>[] {
	state.root = undefined;
	const images = state.images;
	state.images = [];
	return images as Image<W>[];
}

/** Every file and folder of an image with its bytes, and what it may hold. */
function fingerprint({ dir, want }: Image<unknown>) {
	const hash = createHash("sha256").update(JSON.stringify(want) ?? "");
	const names = fs.readdirSync(dir, { recursive: true }).map(String).sort();
	for (const name of names) {
		const path = join(dir, name);
		const bytes = fs.statSync(path).isFile() ? fs.readFileSync(path) : "";
		hash.update(`\0${name}\0${bytes.length}\0`).update(bytes);
	}
	return hash.digest("hex");
}

/**
 * One image of each disk and expectation. Most writes only reach the disk at
 * their commit, so many crash points leave the same bytes, and the same bytes
 * give the same result: checking one of them checks them all (#1950).
 */
export function distinct<W>(images: readonly Image<W>[]): Image<W>[] {
	const seen = new Map<string, Image<W>>();
	for (const image of images) {
		const key = fingerprint(image);
		if (!seen.has(key)) seen.set(key, image);
	}
	return [...seen.values()];
}

/**
 * Copies a folder without its `-shm` files, which a process killed leaves
 * for the next start to rebuild and which Windows keeps locked while open.
 */
function copyTree(from: string, to: string) {
	fs.mkdirSync(to, { recursive: true });
	for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
		const source = join(from, entry.name);
		if (entry.isDirectory()) copyTree(source, join(to, entry.name));
		else if (!entry.name.endsWith("-shm"))
			fs.writeFileSync(join(to, entry.name), fs.readFileSync(source));
	}
}

/** The hook: copies the armed folder, if there is one. */
function image() {
	if (!state.root) return;
	const dir = join(state.into, String(state.images.length));
	copyTree(state.root, dir);
	state.images.push({ dir, want: state.want() });
}

/** `run` as it is, preceded by an image. */
const before =
	<A extends unknown[], R>(run: (...args: A) => R) =>
	(...args: A): R => {
		image();
		return run(...args);
	};

/** `node:sqlite` with an image before each statement that writes. */
export function hookSqlite(sqlite: typeof import("node:sqlite")) {
	class DatabaseSync extends sqlite.DatabaseSync {
		override exec(sql: string) {
			image();
			return super.exec(sql);
		}
		override prepare(sql: string) {
			const statement = super.prepare(sql);
			return new Proxy(statement, {
				get(target, property) {
					if (property === "run")
						return (...args: Parameters<typeof target.run>) => {
							image();
							return target.run(...args);
						};
					const value = Reflect.get(target, property, target);
					return typeof value === "function" ? value.bind(target) : value;
				},
			});
		}
	}
	return {
		...sqlite,
		DatabaseSync,
	};
}

/** `node:fs` with an image before each file operation that changes the disk. */
export const hookFs = (fs: typeof import("node:fs")) => ({
	...fs,
	renameSync: before(fs.renameSync),
	copyFileSync: before(fs.copyFileSync),
	rmSync: before(fs.rmSync),
	writeSync: before(fs.writeSync),
	// The gzip of an export is written by a stream: an image before each chunk.
	createWriteStream: ((...args: Parameters<typeof fs.createWriteStream>) => {
		const stream = fs.createWriteStream(...args);
		const write = stream.write.bind(stream);
		stream.write = ((...chunk: Parameters<typeof write>) => {
			image();
			return write(...chunk);
		}) as typeof stream.write;
		return stream;
	}) as typeof fs.createWriteStream,
});

/**
 * `node:fs/promises` with an image before each rename and each write through
 * a file it opens: the parts of a monthly copy (#1200), so a process killed
 * in the middle of a copy is a crash point too. Also before the plain copy
 * of an export is written (#1406).
 */
export const hookFsPromises = (fs: typeof import("node:fs/promises")) => ({
	...fs,
	rename: before(fs.rename),
	writeFile: before(fs.writeFile),
	open: async (...args: Parameters<typeof fs.open>) => {
		const file = await fs.open(...args);
		file.write = before(file.write.bind(file)) as typeof file.write;
		return file;
	},
});
