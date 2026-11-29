import type { DisplaySettings } from "@rift-legends/contracts";
import { vi } from "vitest";
import type { SettingsApi } from "../src/shared/bridge";

/** A main process that answers `settings:get` and echoes every change. */
export function fakeSettings(initial: DisplaySettings = { fullScreen: false }) {
	let current = initial;
	const listeners = new Set<(settings: DisplaySettings) => void>();
	const emit = (next: DisplaySettings) => {
		current = next;
		for (const listener of [...listeners]) listener(next);
	};
	const api = {
		get: vi.fn(async () => current),
		set: vi.fn(async (patch: Partial<DisplaySettings>) => {
			emit({ ...current, ...patch });
		}),
		subscribe: vi.fn((listener: (settings: DisplaySettings) => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}),
	} satisfies SettingsApi;
	return { api, emit };
}
