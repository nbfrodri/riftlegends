import { get } from "node:https";
import { riotLogoHosts } from "@rift-legends/contracts";
import { communityDragon, dataDragon } from "./catalog";

interface AssetResponse {
	status: number;
	headers: Record<string, string | string[] | undefined>;
	body: AsyncIterable<Uint8Array>;
	dispose?: () => void;
}

export type AssetTransport = (
	url: URL,
	headers: Record<string, string>,
	signal: AbortSignal,
) => Promise<AssetResponse | undefined>;

const timeoutMs = 15_000;
export const wikimedia = "https://upload.wikimedia.org";
/** Wikimedia refuses who does not say what they are. */
const userAgent = "RiftLegends/1.0";
const hosts = new Set([
	dataDragon,
	communityDragon,
	...riotLogoHosts.map((host) => `https://${host}`),
	wikimedia,
]);
const offlineCodes = new Set([
	"EACCES",
	"EPERM",
	"EAI_AGAIN",
	"ENOTFOUND",
	"ENETUNREACH",
	"EHOSTUNREACH",
	"ECONNREFUSED",
	"ECONNRESET",
	"ETIMEDOUT",
	"ERR_STREAM_PREMATURE_CLOSE",
]);

export class NetworkUnavailable extends Error {}

export class AssetHttpError extends Error {
	constructor(
		readonly status: number,
		/** Seconds to wait before another request, as the server says it. */
		readonly retryAfter?: string,
	) {
		super(`Asset request failed (HTTP ${status})`);
	}
}

function networkFailure(error: unknown, signal: AbortSignal): never {
	if (signal.aborted)
		throw new NetworkUnavailable("Asset request timed out", { cause: error });
	if (
		error &&
		typeof error === "object" &&
		"code" in error &&
		typeof error.code === "string" &&
		offlineCodes.has(error.code)
	) {
		throw new NetworkUnavailable("Asset network unavailable", { cause: error });
	}
	throw error;
}

/**
 * Aborts once no byte arrives for `timeoutMs` (#1363): each chunk renews the
 * one timer, so a slow but live download finishes while a stalled one stops.
 */
function idleDeadline() {
	const controller = new AbortController();
	const timer = setTimeout(
		() => controller.abort(new Error("Asset request deadline expired")),
		timeoutMs,
	);
	return {
		signal: controller.signal,
		renew: () => timer.refresh(),
		stop: () => clearTimeout(timer),
	};
}

export const httpsTransport: AssetTransport = (url, headers, signal) =>
	new Promise((resolve, reject) => {
		const request = get(url, { headers, signal }, (response) => {
			// An abort can arrive while the caller opens the destination file.
			response.on("error", reject);
			resolve({
				status: response.statusCode ?? 0,
				headers: response.headers,
				body: response,
				dispose: () => {
					response.destroy();
				},
			});
		});
		request.on("error", reject);
	});

export async function withResponse<T>(
	transport: AssetTransport,
	url: URL,
	headers: Record<string, string>,
	use: (response: AssetResponse) => Promise<T>,
): Promise<T> {
	if (
		url.protocol !== "https:" ||
		!hosts.has(url.origin) ||
		url.username ||
		url.password
	)
		throw new Error("Invalid asset origin");
	const deadline = idleDeadline();
	const { signal } = deadline;
	try {
		const response = await transport(
			url,
			{
				"Accept-Encoding": "identity",
				...(url.origin === wikimedia && { "User-Agent": userAgent }),
				...headers,
			},
			signal,
		).catch((error) => networkFailure(error, signal));
		if (!response) throw new Error("Missing asset response");
		const encoding = response.headers["content-encoding"];
		try {
			if (encoding !== undefined && encoding !== "identity")
				throw new Error("Invalid asset encoding");
			return await use({
				...response,
				body: (async function* () {
					try {
						for await (const chunk of response.body) {
							if (chunk.length) deadline.renew();
							yield chunk;
						}
					} catch (error) {
						networkFailure(error, signal);
					}
				})(),
			});
		} finally {
			response.dispose?.();
		}
	} finally {
		deadline.stop();
	}
}

export function responseLength(value: unknown): number | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== "string" || !/^\d+$/.test(value))
		throw new Error("Invalid asset length");
	const length = Number(value);
	if (!Number.isSafeInteger(length)) throw new Error("Invalid asset length");
	return length;
}
