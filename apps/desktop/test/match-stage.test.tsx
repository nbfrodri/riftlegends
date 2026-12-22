import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
	DraftSessionProvider,
	useDraftSession,
} from "../src/renderer/draft/session";
import { draftStages, stageOf } from "../src/renderer/draft/stages";
import {
	MATCH_SPEED_STORAGE_KEY,
	matchSpeed,
} from "../src/renderer/settings/match-speed";
import { renderWithDraftCore, sideChoiceFor } from "./draft-core";

beforeEach(() => {
	localStorage.clear();
	matchSpeed.get({ reload: true });
});
afterEach(cleanup);

// Shoal on blue whatever the coaches prefer, so Forge plays red.
function shoalOnBlue(view: Parameters<typeof sideChoiceFor>[0]) {
	const side = sideChoiceFor(view, "shoal", "blue");
	return side
		? ({ kind: "side.choose", payload: side } as const)
		: ({ kind: "draft.ai", payload: {} } as const);
}

// The fixture finishes the draft before showing the replay.
function Series({ mine = "forge", remount = 0 }) {
	const { view, options, send, setMine, presentation, present } =
		useDraftSession();
	const stage = stageOf(view, presentation);
	useEffect(() => {
		if (!view) {
			setMine(mine);
			void send("series.start", {
				teams: ["forge", "shoal"],
				format: "bo3",
				fearless: "soft",
				timer: false,
				pool: options.pool,
				seed: 7,
				ai: ["coach", "coach"],
			});
		} else if (stage === "plan") {
			// Both sides are coaches here, so there is no plan to choose.
			present("match");
		} else if (stage !== "match" && stage !== "result") {
			const step = shoalOnBlue(view);
			void send(step.kind, step.payload);
		}
	}, [view, options, send, setMine, mine, present, stage]);
	if (stage !== "match" && stage !== "result") return null;
	const Stage = draftStages[stage];
	return (
		<div data-testid="stage" data-stage={stage}>
			<Stage key={remount} />
		</div>
	);
}

function renderSeries(
	ui = (
		<DraftSessionProvider>
			<Series />
		</DraftSessionProvider>
	),
) {
	return renderWithDraftCore(ui, undefined, undefined, undefined, {
		advanceAfter: (kind) =>
			kind === "series.start" || kind === "draft.ai"
				? (view) => (view.phase === "result" ? null : shoalOnBlue(view))
				: undefined,
	});
}

test("plays once, reads game one while the core prepares game two, and continues to result", async () => {
	const { api, sent } = await renderSeries();
	await screen.findByRole("timer", {}, { timeout: 2500 });
	expect(sent.filter((c) => c.kind === "match.play")).toHaveLength(1);
	// The map tells when each pit's next objective spawns (#886), by the pit
	// (#876), to the second: the dragon at 5:00 and the grubs at 8:00 (#904).
	const pits = within(screen.getByRole("region", { name: "Map" }));
	expect(pits.getByRole("region", { name: "Dragon pit" }).textContent).toMatch(
		// The seeded game takes its first dragon, so the pit names its type (#913).
		/^(Infernal|Mountain|Ocean|Cloud|Hextech|Chemtech) dragonin 0[45]:\d\d/,
	);
	expect(pits.getByRole("region", { name: "Baron pit" }).textContent).toMatch(
		/Void grubsin 0[78]:\d\d/,
	);
	expect(
		api.query.mock.calls.some(
			([q]) => q.kind === "match.view" && q.params.game === 1,
		),
	).toBe(true);
	const score = within(screen.getByRole("group", { name: "Series score" }));
	expect(score.getByText("Game 1")).toBeTruthy();
	expect(
		score.getByRole("img", { name: "Series: Forge 0 to 0 Shoal, best of 3" }),
	).toBeTruthy();
	// #1499: the user's team on the left, in the colour of the side it plays.
	expect(score.getByText("Forge").classList.contains("text-side-red")).toBe(
		true,
	);
	expect(score.getByText("Shoal").classList.contains("text-side-blue")).toBe(
		true,
	);
	fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
	fireEvent.click(screen.getByRole("button", { name: "View result" }));
	expect(screen.getByTestId("stage").dataset.stage).toBe("result");
});

const speed = (value: string) =>
	(screen.getByRole("radio", { name: value }) as HTMLInputElement).checked;

// Plan 32, E3 (J3): each series starts at the speed in Settings; a change in
// the match lasts for the rest of the series and leaves the setting alone.
test("a Bo3 starts at the setting speed and keeps a changed one in game two", async () => {
	localStorage.setItem(MATCH_SPEED_STORAGE_KEY, "4");
	matchSpeed.get({ reload: true });
	await renderSeries();
	await screen.findByRole("timer", {}, { timeout: 2500 });
	expect(speed("×4")).toBe(true);
	fireEvent.click(screen.getByRole("radio", { name: "×16" }));
	expect(speed("×16")).toBe(true);
	expect(matchSpeed.get()).toBe("4");
	expect(localStorage.getItem(MATCH_SPEED_STORAGE_KEY)).toBe("4");
	fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
	fireEvent.click(screen.getByRole("button", { name: "View result" }));
	fireEvent.click(
		await screen.findByRole("button", { name: "Next game" }, { timeout: 2500 }),
	);
	const score = await screen.findByRole(
		"group",
		{ name: "Series score" },
		{ timeout: 2500 },
	);
	expect(within(score).getByText("Game 2")).toBeTruthy();
	expect(speed("×16")).toBe(true);
	expect(speed("×1")).toBe(false);
	expect(matchSpeed.get()).toBe("4");
});

/** The user's team second in the series, and a button that reopens the stage. */
function Reopened() {
	const [remount, setRemount] = useState(0);
	return (
		<DraftSessionProvider>
			<button type="button" onClick={() => setRemount(remount + 1)}>
				Reopen
			</button>
			<Series mine="shoal" remount={remount} />
		</DraftSessionProvider>
	);
}

test("a played game reopened keeps the pre-game score when the user's team is second", async () => {
	// Resuming a season series in the match: the core already counts the win.
	await renderSeries(<Reopened />);
	await screen.findByRole("timer", {}, { timeout: 2500 });
	await screen.findByRole("button", { name: "Skip to end" });
	fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
	await screen.findByRole("timer", {}, { timeout: 2500 });
	const score = within(screen.getByRole("group", { name: "Series score" }));
	expect(score.getByText("Game 1")).toBeTruthy();
	expect(
		score.getByRole("img", { name: "Series: Shoal 0 to 0 Forge, best of 3" }),
	).toBeTruthy();
});
