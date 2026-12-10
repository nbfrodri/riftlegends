import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, rmdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { careerId } from "@rift-legends/contracts";

// What a process killed in the middle of a write leaves in the careers folder,
// and the start of the app sweeps away (#810, #1164, #1366). Each name below
// is one only the app writes, so nothing else is ever removed.

const isId = (id: string) => careerId.safeParse(id).success;

/** An unfinished import: `<id>.sqlite.part`, or one of its journals. */
const IMPORT = /^(.+)\.sqlite\.part(-wal|-shm|-journal)?$/;

/**
 * A temporary of the atomic writer (#973): `.<name>.<16 hex>.tmp` and its
 * journals, for a career (`<id>.sqlite`) or one of its copies.
 */
const SUFFIX = "\\.sqlite\\.[0-9a-f]{16}\\.tmp(?:-wal|-shm|-journal)?$";
const CAREER_TEMPORARY = new RegExp(`^\\.(.+)${SUFFIX}`);
const COPY = "(?:safety|safety-migrate|month-\\d{4}-(?:0[1-9]|1[0-2]))";
const COPY_TEMPORARY = new RegExp(`^\\.${COPY}${SUFFIX}`);
/** A copy of `backups/<id>/`, or one of its journals. */
const COPY_FILE = new RegExp(`^${COPY}\\.sqlite(?:-wal|-shm|-journal)?$`);

/** The plain copy an export gzips (#1366), and its journals. */
const EXPORT_SCRATCH = /^\.export\.[0-9a-f]{16}\.tmp(?:-wal|-shm|-journal)?$/;

/**
 * A new path in `folder` for the plain copy an export gzips. It lives in the
 * careers folder, which the next start sweeps, and never in the user's.
 */
export const exportScratch = (folder: string) =>
	join(folder, `.export.${randomBytes(8).toString("hex")}.tmp`);

const ownedByCareers = (name: string) => {
	const imported = IMPORT.exec(name)?.[1];
	const temporary = CAREER_TEMPORARY.exec(name)?.[1];
	return (
		(imported !== undefined && isId(imported)) ||
		(temporary !== undefined && isId(temporary)) ||
		EXPORT_SCRATCH.test(name)
	);
};

/** Removes the regular files of `dir` that `owns`; a link is never followed. */
const sweep = (dir: string, owns: (name: string) => boolean) => {
	// A `Dirent` of a link is not a file: the link stays.
	for (const entry of readdirSync(dir, { withFileTypes: true }))
		if (entry.isFile() && owns(entry.name))
			rmSync(join(dir, entry.name), { force: true });
};

/**
 * Sweeps the careers folder: unfinished imports, temporaries of the atomic
 * writer and of exports, and the copies of a career a killed delete left
 * without its file. A folder of copies goes only once nothing else is in it.
 */
export function removeLeftovers(folder: string) {
	if (!existsSync(folder)) return;
	sweep(folder, ownedByCareers);
	const backups = join(folder, "backups");
	if (!existsSync(backups)) return;
	for (const entry of readdirSync(backups, { withFileTypes: true })) {
		if (!entry.isDirectory() || !isId(entry.name)) continue;
		const dir = join(backups, entry.name);
		const orphan = !existsSync(join(folder, `${entry.name}.sqlite`));
		sweep(
			dir,
			(name) => COPY_TEMPORARY.test(name) || (orphan && COPY_FILE.test(name)),
		);
		if (orphan && readdirSync(dir).length === 0) rmdirSync(dir);
	}
}
