import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { storedSetting } from "../settings/stored-setting";

/** Kept across careers and app runs; Ajustes > Datos resets it. */
const expandedSetting = storedSetting(
	"riftlegends.sidebar.expanded",
	(value) => (typeof value === "boolean" ? value : null),
	true,
);

/** What the user chose by hand while a series was on screen. */
interface SeriesChoice {
	readonly series: string;
	readonly expanded: boolean;
}

// Never saved: it outlives the sidebar only for Ajustes and the main menu.
let lastChoice: SeriesChoice | null = null;

const isSidebarShortcut = (event: KeyboardEvent) =>
	event.altKey &&
	!event.ctrlKey &&
	!event.metaKey &&
	!event.shiftKey &&
	event.key.toLowerCase() === "b";

/**
 * Whether the sidebar is expanded, and how its button and Alt+B toggle it. A
 * `series` on screen collapses it until the user expands it, which lasts until
 * another series and leaves the saved preference alone (#2239).
 */
export function useSidebarExpanded(series: string | null) {
	const preferred = useSyncExternalStore(expandedSetting.subscribe, () =>
		expandedSetting.get(),
	);
	const [choice, setChoice] = useState(lastChoice);
	const expanded = series
		? choice?.series === series && choice.expanded
		: preferred;
	const choose = useCallback((next: SeriesChoice | null) => {
		lastChoice = next;
		setChoice(next);
	}, []);
	useEffect(() => {
		if (series && lastChoice && lastChoice.series !== series) choose(null);
	}, [series, choose]);
	const toggle = useCallback(() => {
		if (series) choose({ series, expanded: !expanded });
		else expandedSetting.set(!expanded);
	}, [series, expanded, choose]);
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!isSidebarShortcut(event)) return;
			event.preventDefault();
			if (!event.repeat) toggle();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [toggle]);
	return [expanded, toggle] as const;
}
