import { rm } from "node:fs/promises";
import { join } from "node:path";
import { maxImageBytes, maxMinimapBytes, minimapFiles } from "./catalog";
import { cachePath, type Digest, readBytes, writeBytes } from "./disk";
import { downloadFile } from "./download";
import { minimapSide, upscaleMinimapPng } from "./minimap-upscale";
import { pngHeader } from "./png";
import { type AssetTransport, NetworkUnavailable } from "./transport";

/** Turns a downloaded minimap PNG into the one the match map shows (#1310). */
export type MinimapUpscale = (png: Buffer) => Promise<Buffer>;

/**
 * The enlarged minimap, only from a minimap-sized PNG and only within the
 * cache's limit; otherwise it throws with the reason.
 */
async function enlarge(raw: Buffer, upscale: MinimapUpscale) {
	const { width, height } = pngHeader(raw);
	if (width !== height || width < 1 || width > minimapSide)
		throw new Error(`Not a minimap size: ${width}×${height}`);
	const enlarged = await upscale(raw);
	if (enlarged.length > maxMinimapBytes)
		throw new Error(`Enlarged minimap of ${enlarged.length} bytes`);
	return enlarged;
}

/** In this thread; main runs it in a worker so the window never stalls. */
export const upscaleHere: MinimapUpscale = async (png) =>
	upscaleMinimapPng(png);

/**
 * Downloads the minimap and each elemental rift into `root`, enlarged. Each is
 * optional: a missing one is skipped, and one the codec cannot read is kept
 * as downloaded. Returns the manifest entries of those it wrote.
 */
export async function downloadMinimaps(
	root: string,
	version: string,
	transport: AssetTransport,
	upscale: MinimapUpscale,
	/** Called after each minimap, downloaded and enlarged or skipped. */
	done: () => void = () => {},
	maps = minimapFiles(version),
): Promise<Record<string, Digest>> {
	const files: Record<string, Digest> = {};
	try {
		for (const { path, file } of maps) {
			try {
				await downloadFile(root, file, transport);
			} catch (error) {
				if (error instanceof NetworkUnavailable) throw error;
				done();
				continue;
			}
			const raw = await readBytes(
				await cachePath(root, file.path),
				maxImageBytes,
			);
			if (!raw) {
				done();
				continue;
			}
			// The download stays as it is when it cannot be enlarged.
			const bytes = await enlarge(raw, upscale).catch((error: unknown) => {
				const reason = error instanceof Error ? error.message : String(error);
				console.warn(`Minimap ${path} kept as downloaded: ${reason}`);
				return raw;
			});
			files[path] = await writeBytes(await cachePath(root, path, true), bytes);
			done();
		}
	} finally {
		await rm(join(root, "upstream", "map"), { recursive: true, force: true });
	}
	return files;
}
