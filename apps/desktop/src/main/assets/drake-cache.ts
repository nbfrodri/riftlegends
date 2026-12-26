import { drakeFiles, isRecord, manifestLimit } from "./catalog";
import {
	cachePath,
	type Digest,
	readJson,
	syncDirectory,
	writeJson,
} from "./disk";
import { downloadFile, unavailable } from "./download";
import type { AssetTransport } from "./transport";

/**
 * Downloads the icon of each dragon type (#2142) into `root`. One the server
 * does not have is skipped: that type keeps its fallback. Any other failure is
 * thrown, so the next sync tries again. Returns the manifest entries.
 */
export async function downloadDrakes(
	root: string,
	transport: AssetTransport,
	icons = drakeFiles,
): Promise<Record<string, Digest>> {
	const files: Record<string, Digest> = {};
	for (const file of icons) {
		const digest = await downloadFile(root, file, transport).catch(unavailable);
		if (digest) files[file.path] = digest;
	}
	return files;
}

/**
 * Adds them to a complete cache made before them: only those files are
 * downloaded, and the manifest lists them and marks them as tried in one
 * atomic write, once all have landed.
 */
export async function addDrakes(target: string, transport: AssetTransport) {
	const path = await cachePath(target, "manifest.json");
	const manifest = await readJson(path, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files)) return;
	const files = await downloadDrakes(target, transport);
	await writeJson(path, {
		...manifest,
		drakes: true,
		files: { ...manifest.files, ...files },
	});
	await syncDirectory(target);
}
