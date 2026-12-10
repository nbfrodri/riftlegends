import { rm } from "node:fs/promises";
import { join } from "node:path";
import { maxImageBytes, maxMinimapBytes, minimapFiles } from "./catalog";
import { cachePath, type Digest, readBytes, writeBytes } from "./disk";
import { downloadFile } from "./download";
import { upscaleMinimap } from "./minimap-upscale";
import { decodePng, encodePng, pngSize } from "./png";
import { type AssetTransport, NetworkUnavailable } from "./transport";

/** Turns a downloaded minimap PNG into the one the match map shows (#1310). */
export type MinimapUpscale = (png: Buffer) => Promise<Buffer>;

/** The upstream minimap is 512×512: anything larger is not enlarged. */
const maxUpscaleSide = 512;

/** True for a PNG the upscale may take: square, and no larger than the minimap. */
const upscalable = (png: Buffer) => {
	try {
		const { width, height } = pngSize(png);
		return width === height && width > 0 && width <= maxUpscaleSide;
	} catch {
		return false;
	}
};

/** In this thread; main runs it in a worker so the window never stalls. */
export const upscaleHere: MinimapUpscale = async (png) =>
	encodePng(upscaleMinimap(decodePng(png)));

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
): Promise<Record<string, Digest>> {
	const files: Record<string, Digest> = {};
	try {
		for (const { path, file } of minimapFiles(version)) {
			try {
				await downloadFile(root, file, transport);
			} catch (error) {
				if (error instanceof NetworkUnavailable) throw error;
				continue;
			}
			const raw = await readBytes(
				await cachePath(root, file.path),
				maxImageBytes,
			);
			if (!raw) continue;
			// Only a minimap-sized image is enlarged, and only a result within
			// the cache's limit is kept; otherwise the download stays as it is.
			const enlarged = upscalable(raw)
				? await upscale(raw).catch(() => undefined)
				: undefined;
			const bytes =
				enlarged && enlarged.length <= maxMinimapBytes ? enlarged : raw;
			files[path] = await writeBytes(await cachePath(root, path, true), bytes);
		}
	} finally {
		await rm(join(root, "upstream", "map"), { recursive: true, force: true });
	}
	return files;
}
