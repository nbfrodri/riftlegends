import { draftFacts } from "@rift-legends/contracts";
import { packagedMatchContent } from "@rift-legends/core";
import {
	act,
	cleanup,
	fireEvent,
	screen,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { aiTempo } from "../src/renderer/draft/broadcast/ai-tempo";
import { pacing } from "../src/renderer/draft/broadcast/pacing";
import { DraftScreen } from "../src/renderer/draft/draft-screen";
import {
	confirm,
	firstAvailable,
	toBoard,
	toFirstPick,
} from "./draft-board-kit";
import { renderWithDraftCore } from "./draft-core";

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

type Decision = Extract<
	ReturnType<typeof draftFacts.schema.parse>,
	{ type: "ai.decided" }
>;

// #1010: realistic pace. The core decides at once; the board then shows the
// AI hovering its options and its ban only when it locks.
test("realistic pace: the core decides first and the ban waits for the AI's hovers", async () => {
	const user = userEvent.setup();
	const core = await renderWithDraftCore(
		<DraftScreen />,
		"en-US",
		undefined,
		undefined,
		{ aiPace: "realistic" },
	);
	await toBoard(user);
	await user.click(firstAvailable());
	vi.useFakeTimers();
	fireEvent.click(confirm());
	await advance(10);

	expect(core.sent.at(-1)?.kind).toBe("draft.ai");
	const response = await core.api.send.mock.results.at(-1)?.value;
	const decision = response.facts
		.map((fact: unknown) => draftFacts.schema.parse(fact))
		.find((fact: { type: string }) => fact.type === "ai.decided") as Decision;
	if (!decision.champion) throw new Error("Expected a ban with a champion");
	const personality =
		packagedMatchContent.teams.find((team) => team.id === decision.team)?.coach
			?.personality ?? "balanced";
	const tempo = aiTempo({
		decision,
		personality,
		pace: "realistic",
		reduced: false,
		turnMs: pacing.turnMs,
	});
	expect(tempo.lockMs).toBeGreaterThan(pacing.aiPauseMs);

	const rival = document.querySelector(
		`[data-card-side="${decision.team === "forge" ? "blue" : "red"}"]`,
	) as HTMLElement;
	const banned = () => rival.querySelectorAll('[data-ban-slot="banned"]');
	const panel = () => screen.getByRole("group", { name: "AI decisions" });
	const decisions = () =>
		within(panel()).queryByRole("list", {
			name: "Rival decisions, latest first",
		});

	// The tempo counts from the decision, made within the first 10 ms.
	let elapsed = 10;
	const at = async (ms: number) => {
		await advance(ms - elapsed);
		elapsed = ms;
	};
	for (const beat of tempo.beats) {
		await at(beat.atMs + 5);
		expect(rival.querySelector("[data-ban-preview]")).not.toBeNull();
		expect(rival.getAttribute("data-ai-hover")).toBe(beat.hover);
		expect(banned()).toHaveLength(0);
		expect(decisions()).toBeNull();
	}
	await at(tempo.lockMs - 5);
	expect(banned()).toHaveLength(0);
	await at(tempo.lockMs + 5);
	expect(banned()).toHaveLength(1);
	expect(
		rival
			.querySelector('[data-ban-slot="banned"] [data-card-champion]')
			?.getAttribute("data-card-champion"),
	).toBe(decision.champion);
	expect(decisions()).not.toBeNull();
});

// Two AI picks in a row have equal turns, which the view query keeps as one
// object: the second pick must still come.
test("fast pace: the AI makes two picks in a row", async () => {
	const user = userEvent.setup();
	const core = await renderWithDraftCore(<DraftScreen />);
	await toFirstPick(user);
	await user.click(firstAvailable());
	vi.useFakeTimers();
	fireEvent.click(confirm());
	await advance(10);
	await advance(pacing.aiPauseMs + 10);
	await advance(pacing.aiPauseMs + 10);
	const picks = core.sent.filter((c) => c.kind === "draft.pick");
	expect(picks).toHaveLength(1);
	expect(core.sent.slice(-2).map((c) => c.kind)).toEqual([
		"draft.ai",
		"draft.ai",
	]);
});
