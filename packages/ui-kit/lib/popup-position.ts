/**
 * Where a list opens under its button. Fixed: inside a <dialog> that scrolls,
 * an absolute popup widens the scroll area, and the scrollbar that comes and
 * goes moves everything the dialog shows (#1934).
 */
export const UNDER_ANCHOR = {
	positionMethod: "fixed",
	side: "bottom",
	align: "start",
	sideOffset: 4,
} as const;
