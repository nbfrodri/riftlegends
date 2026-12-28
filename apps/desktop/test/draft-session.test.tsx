import { seriesOptions } from "@rift-legends/contracts";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { careerCore } from "../../../packages/core/career/career.fixtures";
import { CareerSessionProvider } from "../src/renderer/careers/career-session";
import {
	BrowseSessionProvider,
	DraftSessionProvider,
	playerProfile,
	useDraftSession,
} from "../src/renderer/draft/session";
import type { CoreApi } from "../src/shared/bridge";
import { hostCore, renderWithCore } from "./season-core";

afterEach(cleanup);

it("still resolves a past game's player name after his contract expires", () => {
	const game = careerCore();
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	game.move({ type: "contract.expired", player: "forge-top", team: "forge" });
	const options = seriesOptions.parse(
		game.query("series.options", { content: "fictional" }),
	);
	expect(playerProfile(options, "forge-top")?.handle).toBe("Emberjaw");
});

function SessionNumber() {
	return <p>Session {useDraftSession().sessionId}</p>;
}

it("ends the quick session when the draft unmounts", async () => {
	const core = hostCore();
	const { unmount } = await renderWithCore(
		<DraftSessionProvider>
			<SessionNumber />
		</DraftSessionProvider>,
		core,
	);

	await screen.findByText("Session 1");
	expect(core.end).not.toHaveBeenCalled();
	unmount();

	expect(core.end.mock.calls).toEqual([[1]]);
});

it("ends a quick session whose open resolves after unmount", async () => {
	const core = hostCore();
	let finishOpen = () => {};
	const opened = new Promise<Awaited<ReturnType<CoreApi["open"]>>>(
		(resolve) => {
			finishOpen = () => resolve({ ok: true, sessionId: 42 });
		},
	);
	const open = vi.fn<CoreApi["open"]>(() => opened);
	const { unmount } = await renderWithCore(
		<DraftSessionProvider>
			<SessionNumber />
		</DraftSessionProvider>,
		{ ...core, open },
	);

	expect(open).toHaveBeenCalledWith("quick");
	unmount();
	expect(core.end).not.toHaveBeenCalled();
	await act(finishOpen);

	expect(core.end.mock.calls).toEqual([[42]]);
});

it("leaves a borrowed career session open when browsing unmounts", async () => {
	const core = hostCore();
	// Use a real host session that can answer the browse provider's queries.
	const api: CoreApi = core;
	const opened = await api.open("quick");
	if (!opened.ok) throw new Error(opened.error.code);
	const { unmount } = await renderWithCore(
		<CareerSessionProvider
			session={opened.sessionId}
			date="2026-01-01"
			year={2026}
			content="fictional"
		>
			<BrowseSessionProvider>
				<SessionNumber />
			</BrowseSessionProvider>
		</CareerSessionProvider>,
		core,
	);

	await screen.findByText(`Session ${opened.sessionId}`);
	unmount();

	expect(core.open).toHaveBeenCalledTimes(1);
	expect(core.end).not.toHaveBeenCalled();
});
