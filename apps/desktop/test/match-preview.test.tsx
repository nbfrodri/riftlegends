import {
	CONTRACT_VERSION,
	type DraftView,
	type MatchPreview,
} from "@rift-legends/contracts";
import { packagedDraftContent } from "@rift-legends/core";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { viewPreview } from "../../../packages/core/draft/match-preview";
import {
	drafted,
	loaded,
} from "../../../packages/core/draft/match-test-fixture";
import { useOpenSession } from "../src/renderer/core";
import {
	CoachAdaptation,
	TeamPressure,
	useMatchPreview,
} from "../src/renderer/draft/match-preview";
import { forgeDraftStep, renderWithDraftCore } from "./draft-core";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

/** Before game `winners.length + 1` of a final of Forge against Shoal's coach. */
function finalAfter(winners: readonly string[]): MatchPreview {
	const view = viewPreview({
		...drafted(loaded(), [null, "coach"], { format: "bo5", stage: "final" }),
		game: winners.length + 1,
		outcomes: winners.map((winner) => ({ winner, edge: "siege" })),
	});
	if (!view) throw new Error("no preview");
	return view;
}

describe("what weighs on a team before a game", () => {
	const show = async (winners: readonly string[], team: string) => {
		const { stage, teams } = finalAfter(winners);
		const side = teams.find(({ id }) => id === team);
		if (!side) throw new Error(`no ${team}`);
		await renderInLocale(<TeamPressure stage={stage} team={side} />, "es-ES");
	};

	test("in a final, who has the most and the least Experience, with their level", async () => {
		await show([], "shoal");
		expect(screen.getByText("Final: pesa la Experiencia")).toBeTruthy();
		const { experience } = finalAfter([]).teams[1];
		const { best, worst } = experience ?? {};
		for (const player of [best, worst]) {
			if (!player) throw new Error("no extremes");
			expect(screen.getByText(player.handle)).toBeTruthy();
		}
		expect(document.querySelectorAll('[data-slot="level-bar"]')).toHaveLength(
			2,
		);
		expect(screen.queryByText(/Resiliencia|Adaptación/)).toBeNull();
	});

	test("two losses in a row add Resilience, only for who lost them", async () => {
		await show(["shoal", "shoal"], "forge");
		// Both weigh: each has its pair, and the names stay in the tooltips.
		expect(screen.getByText("Experiencia")).toBeTruthy();
		expect(screen.getByText("Resiliencia")).toBeTruthy();
		expect(document.querySelectorAll('[data-slot="level-bar"]')).toHaveLength(
			4,
		);
		cleanup();
		await show(["shoal", "shoal"], "shoal");
		expect(screen.getByText("Final: pesa la Experiencia")).toBeTruthy();
		expect(screen.queryByText(/Resiliencia/)).toBeNull();
	});

	test("the coach who lost says how well he adapts, and in what", async () => {
		const { adaptation } = finalAfter(["shoal"]);
		if (!adaptation) throw new Error("no adaptation");
		expect(adaptation.team).toBe("forge");
		await renderInLocale(<CoachAdaptation adaptation={adaptation} />, "es-ES");
		expect(
			screen.getByText(/^Coach: adaptación (alta|media|baja) en Asedio$/),
		).toBeTruthy();
	});
});

/** The team whose coach adapts, as any screen of the series would read it. */
function Adapting() {
	const open = useOpenSession("quick");
	const [session, setSession] = useState<number>();
	useEffect(() => void open().then(setSession), [open]);
	return session === undefined ? null : <Reader session={session} />;
}
function Reader({ session }: { session: number }) {
	const { data } = useMatchPreview(session);
	return <output>{data ? (data.adaptation?.team ?? "none") : ""}</output>;
}

test("the preview is asked again after each game", async () => {
	const core = await renderWithDraftCore(<Adapting />);
	const told = () => screen.getByRole("status").textContent;
	const start = () =>
		core.act("series.start", {
			teams: ["forge", "shoal"],
			format: "bo3",
			fearless: "soft",
			timer: false,
			pool: packagedDraftContent.champions.map(({ id }) => id),
			seed: 2,
			ai: [null, "coach"],
		});
	const view = async () => {
		const result = await core.api.query({
			v: CONTRACT_VERSION,
			kind: "draft.view",
			sessionId: 1,
			params: {},
		});
		if (!result.ok) throw new Error(JSON.stringify(result));
		return result.view as DraftView;
	};
	await screen.findByRole("status");
	act(start);
	await waitFor(() => expect(told()).toBe("none"));

	for (let now = await view(); now.game === 1; now = await view()) {
		const step =
			now.phase === "result"
				? { kind: "match.play", payload: {} }
				: forgeDraftStep(now as never);
		if (!step) throw new Error("no step");
		act(() => core.act(step.kind, step.payload));
	}
	await waitFor(() => expect(told()).toMatch(/forge|shoal/));
});
