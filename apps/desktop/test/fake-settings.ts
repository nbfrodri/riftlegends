import { type DisplaySettings, UI_SCALES } from "@rift-legends/contracts";
import { vi } from "vitest";
import type { SettingsApi } from "../src/shared/bridge";

const defaults: DisplaySettings = {
	fullScreen: false,
	scale: 100,
	availableScales: UI_SCALES,
};

/** A main process that answers `settings:get` and echoes every change. */
export function fakeSettings(initial: Partial<DisplaySettings> = {}) {
	let current = { ...defaults, ...initial };
	const listeners = new Set<(settings: DisplaySettings) => void>();
	const emit = (next: Partial<DisplaySettings>) => {
		current = { ...current, ...next };
		for (const listener of [...listeners]) listener(current);
	};
	const api = {
		get: vi.fn(async () => current),
		set: vi.fn(async (patch: Partial<DisplaySettings>) => {
			emit(patch);
		}),
		reset: vi.fn(async () => {
			emit({ fullScreen: false, scale: 100 });
		}),
		subscribe: vi.fn((listener: (settings: DisplaySettings) => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}),
	} satisfies SettingsApi;
	/** Changes what main answers without announcing it (a monitor change). */
	const change = (next: Partial<DisplaySettings>) => {
		current = { ...current, ...next };
	};
	return { api, emit, change };
}
