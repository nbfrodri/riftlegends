import { CONTRACT_VERSION, type MatchPreview } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { draftDispatcher } from "../../../packages/core/draft";
import {
	drafted,
	loaded,
	ok,
	run,
} from "../../../packages/core/draft/match-test-fixture";
import { openSession } from "../../../packages/core/server/dispatcher";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

function preview(game = 1) {
	const base = drafted(loaded(), [null, "coach"], { format: "bo5" });
	if (!base.config) throw new Error();
	const state = {
		...base,
		config: { ...base.config, stage: "final" as const },
		game,
		outcomes: Array.from({ length: game - 1 }, () => ({
			winner: "forge",
			edge: "siege" as const,
		})),
	};
	const result = draftDispatcher.query(openSession(1, state), {
		v: CONTRACT_VERSION,
		kind: "match.preview",
		sessionId: 1,
		params: {},
	});
	if (!result.ok) throw new Error(JSON.stringify(result));
	return { state, data: result.view as MatchPreview };
}

test("the preview agrees with the coach, rules and match.started for the same draft and seed", () => {
	const { state, data } = preview();
	expect(data.coach).toMatchObject(
		state.match?.teams.find((t) => t.id === "shoal")?.coach ?? {},
	);
	expect(data.blueSide).toBe(state.match?.rules.blueSide);
	expect(data.stage).toBe("final");
	const played = ok(run(state, "match.play", {}));
	const start = played.facts.find((f) => f.type === "match.started");
	expect(data.rows).toHaveLength(8);
	for (const { part, group, own, rival } of data.rows) {
		expect(start).toMatchObject({
			profiles: {
				blue: { [group]: { [part]: own.total } },
				red: { [group]: { [part]: rival.total } },
			},
		});
		expect(own.causes.length).toBeLessThanOrEqual(3);
	}
});

test("the final names both extremes, then the losing coach adapts and resilience counts", async () => {
	const { PreviewContext } = await import(
		"../src/renderer/draft/match-preview"
	);
	for (const game of [1, 2, 3]) {
		const { data } = preview(game);
		await renderInLocale(<PreviewContext data={data} />, "es-ES");
		const row = screen.getByText("Final: pesa la Experiencia").parentElement;
		if (!row) throw new Error();
		for (const team of data.teams) {
			expect(within(row).getByText(team.experience.best)).toBeTruthy();
			expect(within(row).getByText(team.experience.worst)).toBeTruthy();
		}
		expect(
			Boolean(screen.queryByText(/Adaptación de su coach: .*Asedio/)),
		).toBe(game > 1);
		expect(
			Boolean(screen.queryByText("Tras dos derrotas: pesa la Resiliencia")),
		).toBe(game === 3);
		cleanup();
	}
});

test("mirrored rows announce both strengths for every phase and contest", async () => {
	const { ProfileBars } = await import("../src/renderer/draft/match-preview");
	await renderInLocale(<ProfileBars data={preview().data} />, "es-ES");
	expect(screen.getAllByRole("img")).toHaveLength(8);
	for (const phase of ["Inicio", "Medio", "Final"]) {
		const row = screen.getByRole("img", {
			name: new RegExp(`${phase}.*Forge.*Shoal`),
		});
		expect(row.querySelectorAll("[style*=width]")).toHaveLength(2);
	}
});
