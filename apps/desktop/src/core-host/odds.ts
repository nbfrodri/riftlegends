import type { OddsRequest, OddsView } from "@rift-legends/contracts";
import { createOddsReader } from "@rift-legends/core";
import type { HostResult } from "./host";

export type SessionOdds = ReturnType<typeof sessionOdds>;
type State = Parameters<ReturnType<typeof createOddsReader>>[0];

/** One sample per event loop turn, outside the FIFO of timed requests.
 * Polling only reads a snapshot. Replacing a screen drops its iterator. */
export function sessionOdds(state: () => State) {
	const read = createOddsReader();
	let key: string | undefined;
	let pending: ReturnType<typeof setImmediate> | undefined;
	let view: OddsView | null = null;
	let failed = false;
	function cancel() {
		if (pending) clearImmediate(pending);
		pending = undefined;
		key = undefined;
		view = null;
		failed = false;
	}
	function schedule(steps: Generator<OddsView | null, void>) {
		pending = setImmediate(() => {
			pending = undefined;
			try {
				const step = steps.next();
				if (step.done) return;
				if (step.value) view = step.value;
				if (!view || ("chance" in view && view.chance.provisional))
					schedule(steps);
			} catch {
				// Never log simulation internals or leak them in the error.
				failed = true;
			}
		});
	}
	function query(params: OddsRequest): HostResult {
		const next = JSON.stringify(params);
		if (next === key)
			return failed
				? { ok: false, error: { code: "internal-error", params: {} } }
				: { ok: true, view };
		cancel();
		if (params.screen === "cancel") return { ok: true, view: null };
		try {
			const result = read(state(), params);
			key = next;
			view = result.view;
			if (result.steps) schedule(result.steps);
		} catch (error) {
			if (error instanceof RangeError)
				return { ok: false, error: { code: "wrong-action", params: {} } };
			return { ok: false, error: { code: "internal-error", params: {} } };
		}
		return { ok: true, view };
	}
	return { query, cancel };
}
