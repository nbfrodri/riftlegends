import { lstat, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { isSyncClaim } from "./sync-lock";

function isMissing(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Bytes of every file under `root` (links are not followed); 0 without it. */
export async function folderSize(root: string): Promise<number> {
	let entries: string[];
	try {
		entries = await readdir(root, { recursive: true });
	} catch (error) {
		if (isMissing(error)) return 0;
		throw error;
	}
	let total = 0;
	for (const entry of entries) {
		try {
			const stat = await lstat(join(root, entry));
			if (stat.isFile()) total += stat.size;
		} catch (error) {
			// A sync can replace a file while it is counted.
			if (!isMissing(error)) throw error;
		}
	}
	return total;
}

/**
 * Deletes everything under `root` but `keep` and the sync claims, held by
 * their owners.
 */
export async function emptyFolder(
	root: string,
	keep: readonly string[] = [],
): Promise<void> {
	await mkdir(root, { recursive: true });
	for (const entry of await readdir(root, { withFileTypes: true })) {
		if (keep.includes(entry.name)) continue;
		if (entry.isDirectory() && isSyncClaim(entry.name)) continue;
		await rm(join(root, entry.name), { recursive: true, force: true });
	}
}
