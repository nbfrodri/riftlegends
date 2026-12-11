import { join } from "node:path";
import {
	minimumWindowSize,
	type Rectangle,
	type UiScale,
	type WindowState,
} from "@rift-legends/contracts";
import type {
	BrowserWindow,
	BrowserWindowConstructorOptions,
	WebContents,
} from "electron";
import { CREDIT_LINK_HOSTS } from "../shared/external-links";

type Placement = Pick<
	BrowserWindowConstructorOptions,
	"x" | "y" | "width" | "height" | "fullscreen"
>;

const contains = (area: Rectangle, x: number, y: number) =>
	x >= area.x &&
	x < area.x + area.width &&
	y >= area.y &&
	y < area.y + area.height;

/**
 * Where the window opens (plan 32, D3): the saved bounds if their centre is
 * on a monitor's work area; otherwise centred on the primary one, never
 * smaller than the minimum for the scale (D1). Without saved bounds Electron
 * centres it.
 */
export function windowPlacement(
	state: WindowState,
	workAreas: readonly Rectangle[],
	primary: Rectangle,
	scale: UiScale = 100,
): Placement {
	const minimum = minimumWindowSize(scale);
	const fullscreen = state.fullScreen;
	const { bounds } = state;
	if (!bounds)
		return {
			width: Math.max(1366, minimum.width),
			height: Math.max(768, minimum.height),
			fullscreen,
		};
	const width = Math.max(minimum.width, bounds.width);
	const height = Math.max(minimum.height, bounds.height);
	const onScreen = workAreas.some((area) =>
		contains(
			area,
			bounds.x + Math.floor(width / 2),
			bounds.y + Math.floor(height / 2),
		),
	);
	if (onScreen) return { x: bounds.x, y: bounds.y, width, height, fullscreen };
	const fitted = {
		width: Math.max(minimum.width, Math.min(width, primary.width)),
		height: Math.max(minimum.height, Math.min(height, primary.height)),
	};
	return {
		x: primary.x + Math.floor((primary.width - fitted.width) / 2),
		y: primary.y + Math.floor((primary.height - fitted.height) / 2),
		...fitted,
		fullscreen,
	};
}

/**
 * On Wayland, Electron grows a frameless window by its shadow insets (12×22
 * px, 6 px to the left on Hyprland) when the compositor first configures it,
 * so saved bounds would grow on every launch (#787). That first configure
 * gives back the bounds the window opened with. A tiled, maximized, full
 * screen or smaller window keeps what it got. Electron reports the resize
 * late, so closing before it checks too; call it before `registerSettings`,
 * whose close saves the bounds.
 */
export function keepOpeningBounds(
	window: Pick<
		BrowserWindow,
		"getBounds" | "setBounds" | "isMaximized" | "isFullScreen" | "once"
	>,
) {
	const opened = window.getBounds();
	let checked = false;
	const check = () => {
		if (checked) return;
		checked = true;
		const { width, height } = window.getBounds();
		if (
			!window.isMaximized() &&
			!window.isFullScreen() &&
			(width > opened.width || height > opened.height)
		)
			window.setBounds(opened);
	};
	window.once("resize", check);
	window.once("close", check);
}

/**
 * Electron on Wayland. A Wayland compositor shows no window before its first
 * frame, and it gives a hidden window no frames, so there the window shows at
 * once instead of waiting for `ready-to-show` (#933).
 */
export const isWayland = (
	platform: NodeJS.Platform,
	env: Readonly<Record<string, string | undefined>>,
) =>
	platform === "linux" &&
	(env.XDG_SESSION_TYPE === "wayland" || !!env.WAYLAND_DISPLAY);

/**
 * Shows a window that opened hidden once its page has painted (#933): on
 * Windows a window shown earlier is white for a few frames, whatever its
 * background colour. A window saved maximized maximizes then, because
 * maximizing shows it. Without a painted frame it shows after `timeoutMs`.
 */
export function revealWindow(
	window: Pick<
		BrowserWindow,
		"isVisible" | "isDestroyed" | "show" | "maximize" | "once"
	>,
	maximize: boolean,
	timeoutMs = 3000,
) {
	if (window.isVisible()) {
		if (maximize) window.maximize();
		return;
	}
	let shown = false;
	const show = () => {
		clearTimeout(timer);
		if (shown || window.isDestroyed()) return;
		shown = true;
		if (maximize) window.maximize();
		window.show();
	};
	const timer = setTimeout(show, timeoutMs);
	window.once("ready-to-show", show);
}

/**
 * DevTools stay off in packaged builds unless the app was launched with
 * `--devtools`, to debug what players report (#1325).
 */
export const devToolsAllowed = (packaged: boolean, argv: readonly string[]) =>
	!packaged || argv.includes("--devtools");

export function createMainWindowOptions(
	placement: Placement = { width: 1366, height: 768 },
	scale: UiScale = 100,
	show = true,
	devTools = true,
): BrowserWindowConstructorOptions {
	const minimum = minimumWindowSize(scale);
	return {
		title: "Rift Legends",
		frame: false,
		// #933: until its page paints, Electron fills the window with this
		// colour (white by default). It is `--color-canvas` of the ui-kit tokens.
		backgroundColor: "#101420",
		show,
		...placement,
		minWidth: minimum.width,
		minHeight: minimum.height,
		webPreferences: {
			// The first paint is already at the saved scale (D1).
			zoomFactor: scale / 100,
			preload: join(__dirname, "../preload/index.js"),
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
			devTools,
		},
	};
}

export function secureNavigation(
	contents: Pick<WebContents, "on" | "setWindowOpenHandler">,
	openExternal: (url: string) => Promise<void>,
) {
	contents.on("will-navigate", (event) => event.preventDefault());
	contents.setWindowOpenHandler(({ url }) => {
		const target = URL.parse(url);
		if (
			target?.protocol === "https:" &&
			CREDIT_LINK_HOSTS.includes(target.host) &&
			!target.username &&
			!target.password
		) {
			void openExternal(target.href).catch((error: unknown) => {
				console.error("Could not open the credits link", error);
			});
		}
		return { action: "deny" };
	});
}
