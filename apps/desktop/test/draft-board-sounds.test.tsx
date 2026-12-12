import { cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DraftScreen } from "../src/renderer/draft/draft-screen";
import {
	boardFixture,
	confirmAndWaitForRival,
	firstAvailable,
	startFixtureBoard,
} from "./draft-board-kit";
import { renderWithDraftCore } from "./draft-core";

const sound = vi.hoisted(() => ({ play: vi.fn(), preload: vi.fn() }));
vi.mock("../src/renderer/sound", () => ({
	playSound: sound.play,
	preloadSounds: sound.preload,
}));

beforeEach(() => {
	sound.play.mockClear();
	sound.preload.mockClear();
});
afterEach(cleanup);

const played = () => sound.play.mock.calls.map(([id]) => id);

async function renderBoard(prefillBans = false) {
	await renderWithDraftCore(
		<DraftScreen />,
		undefined,
		undefined,
		undefined,
		boardFixture(prefillBans),
	);
	await startFixtureBoard();
}

describe("draft sounds on the board (#472)", () => {
	test("the draft preloads its sounds", async () => {
		await renderWithDraftCore(<DraftScreen />);
		expect(sound.preload).toHaveBeenCalled();
	});

	test("selecting a champion plays select; confirming a ban plays ban, also the rival's", async () => {
		const user = userEvent.setup();
		await renderBoard();
		expect(played()).toEqual([]);

		await user.click(firstAvailable());
		expect(played()).toEqual(["select"]);

		await confirmAndWaitForRival();
		// Mine, then the rival's.
		expect(played()).toEqual(["select", "ban", "ban"]);
	});

	test("confirming my pick locks it in; the rival's picks play pick", async () => {
		const user = userEvent.setup();
		await renderBoard(true);
		sound.play.mockClear();

		await user.click(firstAvailable());
		await confirmAndWaitForRival();
		// The rival picks next, one champion per AI pause.
		await waitFor(() => expect(played()).toEqual(["select", "lock", "pick"]));
	});
});
