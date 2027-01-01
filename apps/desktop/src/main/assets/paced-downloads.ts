import { setTimeout } from "node:timers/promises";
import { AssetHttpError, wikimedia } from "./transport";

// Wikimedia Commons refuses (429) whoever asks for photos in a row (#2220): its
// files are asked for one by one, with a gap, and again when the server says.

const gapMs = 3_000;
/** What a refusal without a time to wait means. */
const refusedMs = 10_000;
/** A server that asks for longer is left alone until the next start. */
const longestMs = 60_000;
const tries = 5;

export interface Pace {
	/** Rejects once nobody wants the files any more. */
	wait: (ms: number) => Promise<unknown>;
}

export const paceOf = (signal?: AbortSignal): Pace => ({
	wait: (ms) =>
		setTimeout(ms, undefined, { ref: false, ...(signal && { signal }) }),
});

export const isPaced = ({ origin }: URL) => origin === wikimedia;

function waitAfter({ retryAfter }: AssetHttpError) {
	const seconds = /^\d{1,9}$/.test(retryAfter ?? "") ? Number(retryAfter) : NaN;
	return Math.max(gapMs, Number.isNaN(seconds) ? refusedMs : seconds * 1_000);
}

/** The server does not want more requests for now. */
class Refused extends Error {}

async function downloadPatiently(
	download: () => Promise<void>,
	{ wait }: Pace,
): Promise<void> {
	for (let left = tries - 1; ; left--) {
		try {
			return await download();
		} catch (error) {
			if (!(error instanceof AssetHttpError) || error.status !== 429)
				throw error;
			const ms = waitAfter(error);
			if (!left || ms > longestMs) throw new Refused();
			await wait(ms);
		}
	}
}

/**
 * Downloads `files` in turn, waiting between them. `failed` gets the error of
 * one; a server that keeps on refusing fails all that are left.
 */
export async function downloadPaced<T>(
	files: readonly T[],
	download: (file: T) => Promise<void>,
	failed: (file: T, error: unknown) => void,
	pace: Pace,
): Promise<void> {
	for (const [at, file] of files.entries()) {
		if (at) await pace.wait(gapMs);
		try {
			await downloadPatiently(() => download(file), pace);
		} catch (error) {
			if (!(error instanceof Refused)) {
				failed(file, error);
				continue;
			}
			for (const left of files.slice(at)) failed(left, error);
			return;
		}
	}
}
