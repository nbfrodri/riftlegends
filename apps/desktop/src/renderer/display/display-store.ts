import type { SettingsApi } from "../../shared/bridge";

// Plan 32, D2: full screen lives in main (F11 and the window manager can
// change it too); the page mirrors main's state.

let api: SettingsApi | undefined;
let fullScreen = false;
const listeners = new Set<() => void>();

function update(next: boolean) {
	if (next === fullScreen) return;
	fullScreen = next;
	for (const listener of [...listeners]) listener();
}

/** Mirrors main's display settings; call once at startup. Returns the disconnect. */
export function connectDisplaySettings(next: SettingsApi): () => void {
	api = next;
	let changed = false;
	const unsubscribe = next.subscribe((settings) => {
		changed = true;
		update(settings.fullScreen);
	});
	// A change that arrives first is newer than this answer.
	void next.get().then((settings) => {
		if (!changed && api === next) update(settings.fullScreen);
	});
	return () => {
		unsubscribe();
		if (api === next) api = undefined;
		update(false);
	};
}

export const getFullScreen = () => fullScreen;

export function subscribeFullScreen(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Main switches and then announces it, so the page follows its answer. */
export function setFullScreen(value: boolean): void {
	void api?.set({ fullScreen: value });
}
