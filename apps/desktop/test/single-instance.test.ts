import { EventEmitter } from "node:events";
import { expect, test, vi } from "vitest";
import { holdSingleInstance } from "../src/main/single-instance";

// Plan 28, L5: a second copy of the game does not start; the first one comes
// to the front instead.

function setup(gotLock: boolean) {
	const app = Object.assign(new EventEmitter(), {
		requestSingleInstanceLock: vi.fn(() => gotLock),
		quit: vi.fn(),
	});
	const state = { minimized: false };
	const window = {
		isMinimized: () => state.minimized,
		restore: vi.fn(() => {
			state.minimized = false;
		}),
		show: vi.fn(),
		focus: vi.fn(),
	};
	return { app, window, state };
}

test("the first instance keeps the lock and goes on", () => {
	const { app } = setup(true);
	expect(holdSingleInstance(app as never, () => undefined)).toBe(true);
	expect(app.requestSingleInstanceLock).toHaveBeenCalledOnce();
	expect(app.quit).not.toHaveBeenCalled();
});

test("a second instance quits without opening anything", () => {
	const { app } = setup(false);
	expect(holdSingleInstance(app as never, () => undefined)).toBe(false);
	expect(app.quit).toHaveBeenCalledOnce();
	expect(app.listenerCount("second-instance")).toBe(0);
});

test("a second instance brings the open window to the front, restoring it if minimized", () => {
	const { app, window, state } = setup(true);
	holdSingleInstance(app as never, () => window as never);
	state.minimized = true;
	app.emit("second-instance");
	expect(window.restore).toHaveBeenCalledOnce();
	expect(window.show).toHaveBeenCalledOnce();
	expect(window.focus).toHaveBeenCalledOnce();

	app.emit("second-instance");
	expect(window.restore).toHaveBeenCalledOnce();
	expect(window.focus).toHaveBeenCalledTimes(2);
});

test("a second instance before the window exists changes nothing", () => {
	const { app } = setup(true);
	holdSingleInstance(app as never, () => undefined);
	expect(() => app.emit("second-instance")).not.toThrow();
});
