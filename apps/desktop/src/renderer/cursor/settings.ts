import { storedSetting } from "../settings/stored-setting";

export const GAME_CURSOR_STORAGE_KEY = "riftlegends.gameCursor";

/** The game cursor is on unless the player turned it off (#515). */
const gameCursor = storedSetting(
	GAME_CURSOR_STORAGE_KEY,
	(value) => (value === false ? false : null),
	true,
);

export const getGameCursor = gameCursor.get;
export const subscribeGameCursor = gameCursor.subscribe;

function mark(enabled: boolean) {
	document.documentElement.dataset.gameCursor = enabled ? "on" : "off";
}

/** Marks the document from the stored choice; call once at startup. */
export function initGameCursor(): void {
	mark(getGameCursor({ reload: true }));
}

export function setGameCursor(enabled: boolean): void {
	mark(enabled);
	gameCursor.set(enabled);
}
