import { expect, test, vi } from "vitest";
import { createSettingsApi } from "../src/preload/settings";
import { settingsChannels } from "../src/shared/bridge";

type Listener = (event: unknown, value: unknown) => void;

function setup() {
	const listeners = new Set<Listener>();
	const ipc = {
		invoke: vi.fn(async () => ({ fullScreen: false })),
		on: vi.fn((_channel: string, listener: Listener) => {
			listeners.add(listener);
		}),
		off: vi.fn((_channel: string, listener: Listener) => {
			listeners.delete(listener);
		}),
	};
	const emit = (value: unknown) => {
		for (const listener of [...listeners]) listener({}, value);
	};
	return { ipc, emit, api: createSettingsApi(ipc as never) };
}

test("plan 32: window.riftlegends.settings reads and changes main's settings", async () => {
	const { ipc, api } = setup();
	expect(await api.get()).toEqual({ fullScreen: false });
	expect(ipc.invoke).toHaveBeenLastCalledWith(settingsChannels.get);
	await api.set({ fullScreen: true });
	expect(ipc.invoke).toHaveBeenLastCalledWith(settingsChannels.set, {
		fullScreen: true,
	});
	await api.reset();
	expect(ipc.invoke).toHaveBeenLastCalledWith(settingsChannels.reset);
});

test("subscribe hears every change until it unsubscribes", () => {
	const { ipc, emit, api } = setup();
	const listener = vi.fn();
	const unsubscribe = api.subscribe(listener);
	expect(ipc.on).toHaveBeenCalledWith(
		settingsChannels.changed,
		expect.any(Function),
	);
	emit({ fullScreen: true });
	expect(listener).toHaveBeenCalledExactlyOnceWith({ fullScreen: true });
	unsubscribe();
	emit({ fullScreen: false });
	expect(listener).toHaveBeenCalledOnce();
});
