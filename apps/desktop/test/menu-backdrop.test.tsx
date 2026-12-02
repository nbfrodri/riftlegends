import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MenuBackdrop } from "../src/renderer/menu-backdrop/backdrop";

// The WebGL scene is replaced by a fake: these tests pin when the backdrop
// creates, plays, pauses, freezes and destroys it (#844).
const fake = vi.hoisted(() => {
	const scene = {
		play: vi.fn(),
		pause: vi.fn(),
		still: vi.fn(),
		point: vi.fn(),
		destroy: vi.fn(),
	};
	return { scene, create: vi.fn(async (_canvas: HTMLCanvasElement) => scene) };
});
vi.mock("../src/renderer/menu-backdrop/scene", () => ({
	createMenuScene: fake.create,
}));

let hidden = false;

beforeEach(() => {
	hidden = false;
	Object.defineProperty(document, "hidden", {
		configurable: true,
		get: () => hidden,
	});
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
		{} as never,
	);
	for (const spy of [fake.create, ...Object.values(fake.scene)])
		spy.mockClear();
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	delete document.documentElement.dataset.motion;
});

const mount = async () => {
	const view = render(<MenuBackdrop />);
	await act(async () => {});
	return view;
};

const systemReduces = () => {
	const media = window.matchMedia("(prefers-reduced-motion: reduce)");
	vi.spyOn(media, "matches", "get").mockReturnValue(true);
	vi.spyOn(window, "matchMedia").mockReturnValue(media);
};

const setHidden = (value: boolean) =>
	act(() => {
		hidden = value;
		document.dispatchEvent(new Event("visibilitychange"));
	});

test("draws one scene on a canvas behind the menu and plays it", async () => {
	const { container } = await mount();
	const backdrop = container.firstElementChild;
	expect(backdrop?.getAttribute("aria-hidden")).toBe("true");
	const canvas = backdrop?.querySelector("canvas");
	expect(fake.create).toHaveBeenCalledTimes(1);
	expect(fake.create.mock.calls[0]?.[0]).toBe(canvas);
	expect(fake.scene.play).toHaveBeenCalledTimes(1);
	expect(fake.scene.still).not.toHaveBeenCalled();
});

test("destroys the scene when the menu unmounts", async () => {
	const { unmount } = await mount();
	unmount();
	expect(fake.scene.destroy).toHaveBeenCalledTimes(1);
});

test("a scene that is ready after the menu left is destroyed and never plays", async () => {
	const { unmount } = render(<MenuBackdrop />);
	unmount();
	await act(async () => {});
	expect(fake.scene.destroy).toHaveBeenCalledTimes(1);
	expect(fake.scene.play).not.toHaveBeenCalled();
});

test("without WebGL there is no scene, only the CSS layers", async () => {
	vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
	await mount();
	expect(fake.create).not.toHaveBeenCalled();
});

test("pauses while the window is hidden and plays again when shown", async () => {
	await mount();
	setHidden(true);
	expect(fake.scene.pause).toHaveBeenCalledTimes(1);
	setHidden(false);
	expect(fake.scene.play).toHaveBeenCalledTimes(2);
});

test("a window hidden at start does not play until shown", async () => {
	hidden = true;
	await mount();
	expect(fake.scene.play).not.toHaveBeenCalled();
	setHidden(false);
	expect(fake.scene.play).toHaveBeenCalledTimes(1);
});

test("with reduced motion from the system it shows a still frame", async () => {
	systemReduces();
	await mount();
	expect(fake.scene.still).toHaveBeenCalledTimes(1);
	expect(fake.scene.play).not.toHaveBeenCalled();
	setHidden(true);
	setHidden(false);
	expect(fake.scene.play).not.toHaveBeenCalled();
});

test("reduce motion in Settings freezes it while mounted, and lifting it plays again", async () => {
	await mount();
	await act(async () => {
		document.documentElement.dataset.motion = "reduce";
	});
	expect(fake.scene.still).toHaveBeenCalledTimes(1);
	await act(async () => {
		delete document.documentElement.dataset.motion;
	});
	expect(fake.scene.play).toHaveBeenCalledTimes(2);
});

test("follows the pointer from -1 to 1 on each axis, but not with reduced motion", async () => {
	await mount();
	fireEvent.pointerMove(window, { clientX: window.innerWidth, clientY: 0 });
	expect(fake.scene.point).toHaveBeenLastCalledWith(1, -1);
	cleanup();
	fake.scene.point.mockClear();
	document.documentElement.dataset.motion = "reduce";
	await mount();
	fireEvent.pointerMove(window, { clientX: 0, clientY: 0 });
	expect(fake.scene.point).not.toHaveBeenCalled();
});
