import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import type { WindowControls } from "../shared/bridge";
import {
	getFullScreen,
	subscribeDisplaySettings,
} from "./display/display-store";

function Glyph({ path }: { path: string }) {
	return (
		<svg
			aria-hidden="true"
			width="13"
			height="13"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.65"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d={path} />
		</svg>
	);
}

const controlButton =
	"grid h-full w-11 cursor-pointer place-items-center text-muted [app-region:no-drag] hover:bg-surface hover:text-text";

const WindowControlsContext = createContext<WindowControls | undefined>(
	undefined,
);

/** The controls of the window frame, for actions outside the title bar. */
export const useWindowControls = () => useContext(WindowControlsContext);

export function WindowFrame({
	controls,
	children,
}: {
	controls: WindowControls;
	children: ReactNode;
}) {
	return (
		<WindowControlsContext.Provider value={controls}>
			<div className="flex h-dvh flex-col">
				<TitleBar controls={controls} />
				{children}
			</div>
		</WindowControlsContext.Provider>
	);
}

export function TitleBar({ controls }: { controls: WindowControls }) {
	const { t } = useTranslation();
	const [maximized, setMaximized] = useState(false);
	const [canMinimize, setCanMinimize] = useState(false);
	useEffect(() => {
		let active = true;
		void controls.canMinimize().then((supported) => {
			if (active) setCanMinimize(supported);
		});
		return () => {
			active = false;
		};
	}, [controls]);
	useEffect(() => {
		let acceptInitialState = true;
		const unsubscribe = controls.onMaximizedChange((state) => {
			acceptInitialState = false;
			setMaximized(state);
		});
		void controls.isMaximized().then((initial) => {
			if (acceptInitialState) setMaximized(initial);
		});
		return () => {
			acceptInitialState = false;
			unsubscribe();
		};
	}, [controls]);

	const toggleLabel = t(
		maximized ? "shell.window.restore" : "shell.window.maximize",
	);
	const minimizeLabel = t("shell.window.minimize");
	const closeLabel = t("shell.window.close");
	// Plan 32, D2: full screen hides the bar; F11 brings it back.
	const fullScreen = useSyncExternalStore(
		subscribeDisplaySettings,
		getFullScreen,
	);
	if (fullScreen) return null;
	// app-region: Electron turns the bar into the native caption (move and
	// double-click) and swallows its pointer events; the buttons opt out.
	return (
		<header className="sticky top-0 z-10 flex h-8 items-center justify-between border-line border-b bg-canvas font-bold font-display text-[12px] text-text leading-none tracking-[-0.02em] select-none [app-region:drag]">
			<div className="ms-4 flex items-center gap-2">
				<img
					className="block"
					src="./mark-small.svg"
					alt=""
					width="16"
					height="16"
				/>
				<span>{t("shell.title")}</span>
			</div>
			<div className="flex h-full [app-region:no-drag]">
				{canMinimize && (
					<Tooltip content={minimizeLabel} side="bottom">
						<button
							type="button"
							className={controlButton}
							aria-label={minimizeLabel}
							onClick={() => void controls.minimize()}
						>
							<Glyph path="M5 12h14" />
						</button>
					</Tooltip>
				)}
				<Tooltip content={toggleLabel} side="bottom">
					<button
						type="button"
						className={controlButton}
						aria-label={toggleLabel}
						onClick={() => void controls.toggleMaximize()}
					>
						<Glyph
							path={
								maximized ? "M8 8V4h12v12h-4 M4 8h12v12H4z" : "M5 5h14v14H5z"
							}
						/>
					</button>
				</Tooltip>
				<Tooltip content={closeLabel} side="bottom">
					<button
						type="button"
						className={controlButton}
						aria-label={closeLabel}
						onClick={() => void controls.close()}
					>
						<Glyph path="M5 5l14 14 M19 5 5 19" />
					</button>
				</Tooltip>
			</div>
		</header>
	);
}
