import {
	type DisplaySettings,
	UI_SCALES,
	type UiScale,
} from "@rift-legends/contracts";
import type { SettingsApi } from "../../shared/bridge";

// Plan 32, D1 and D2: full screen and the interface scale live in main (F11
// and the window manager can change full screen too); the page mirrors
// main's state.

const initial: DisplaySettings = {
	fullScreen: false,
	scale: 100,
	availableScales: UI_SCALES,
};

let api: SettingsApi | undefined;
let display = initial;
const listeners = new Set<() => void>();

function update(next: DisplaySettings) {
	display = next;
	for (const listener of [...listeners]) listener();
}

/** Mirrors main's display settings; call once at startup. Returns the disconnect. */
export function connectDisplaySettings(next: SettingsApi): () => void {
	api = next;
	let changed = false;
	const unsubscribe = next.subscribe((settings) => {
		changed = true;
		update(settings);
	});
	// A change that arrives first is newer than this answer.
	void next.get().then((settings) => {
		if (!changed && api === next) update(settings);
	});
	return () => {
		unsubscribe();
		if (api === next) api = undefined;
		update(initial);
	};
}

/** Asks main again: the window may be on another screen now (D1). */
export function refreshDisplaySettings(): void {
	const current = api;
	void current?.get().then((settings) => {
		if (api === current) update(settings);
	});
}

export const getDisplaySettings = () => display;
export const getFullScreen = () => display.fullScreen;

export function subscribeDisplaySettings(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Main switches and then announces it, so the page follows its answer. */
export function setFullScreen(value: boolean): void {
	void api?.set({ fullScreen: value });
}

/** Main goes back to its defaults (plan 32, C4). Without main, nothing to do. */
export const resetMainSettings = async (): Promise<void> => api?.reset();

/** Main applies it and announces it; a scale that does not fit is refused. */
export function setScale(scale: UiScale): void {
	void api?.set({ scale }).catch(refreshDisplaySettings);
}
