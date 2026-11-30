import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createAppRouter } from "../src/renderer/router";
import { hostCore, renderWithCore } from "./season-core";

// Plan 33, SV23 (#716): «Ver sorteo» next to the stage selector of the hub
// when the chosen stage has a known draw; it opens the ceremony, which closes
// back to the hub. The ceremony itself is tested on its own (#713); here a
// stand-in says which draw it opens and how it ends.

vi.mock("../src/renderer/competition/draw/stage-draw-ceremony", () => ({
	StageDrawCeremony: ({
		competition,
		stage,
		end,
		onClose,
	}: {
		competition: string;
		stage: string;
		end: string;
		onClose: () => void;
	}) => (
		<div role="dialog" aria-label={`Draw ${competition} ${stage} ${end}`}>
			<button type="button" onClick={onClose}>
				Done
			</button>
		</div>
	),
}));

vi.setConfig({ testTimeout: 60_000 });

afterEach(() => {
	cleanup();
	window.history.replaceState(null, "", "/");
});

/** The fictional league with a draw of its playoffs in the given state. */
function leagueWithDraw(
	status: "waiting" | "ready",
	stages: readonly string[] = ["playoffs"],
) {
	const api = hostCore();
	const query = api.query.getMockImplementation() as (
		q: unknown,
	) => Promise<{ ok: boolean; view?: unknown }>;
	api.query.mockImplementation((async (q: { kind: string }) => {
		const result = await query(q);
		if (q.kind === "season.overview" && result.ok) {
			const view = result.view as {
				competitions: {
					draws: { stage: string; stages: string[]; status: string }[];
				}[];
			};
			for (const competition of view.competitions)
				competition.draws = [
					{ stage: "playoffs", stages: [...stages], status },
				];
		}
		return result;
	}) as never);
	return api;
}

async function openHub(
	status: "waiting" | "ready",
	path = "/competicion/rift-league?stage=playoffs",
	locale = "en-US",
	stages: readonly string[] = ["playoffs"],
) {
	await renderWithCore(
		<RouterProvider router={createAppRouter(path)} />,
		leagueWithDraw(status, stages),
		locale,
	);
	await screen.findByRole(
		"combobox",
		{ name: /Stage|Fase/ },
		{ timeout: 30_000 },
	);
	return userEvent.setup();
}

const viewDraw = () => screen.queryByRole("button", { name: "View draw" });

describe("SV23: «Ver sorteo» in the hub", () => {
	test("a stage with a known draw opens its ceremony, which closes back to the hub", async () => {
		const user = await openHub("ready");
		const button = viewDraw();
		expect(button).toBeTruthy();
		// Next to the stage selector, in the same row.
		const selector = screen.getByRole("combobox", { name: "Stage" });
		expect(button?.parentElement).toBe(selector.parentElement);
		expect(screen.queryByRole("dialog")).toBeNull();
		await user.click(button as HTMLElement);
		const dialog = screen.getByRole("dialog", {
			name: "Draw rift-league playoffs close",
		});
		await user.click(within(dialog).getByRole("button", { name: "Done" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		// It can be watched again.
		await user.click(viewDraw() as HTMLElement);
		expect(screen.getByRole("dialog")).toBeTruthy();
	});

	test("before the draw is known there is no button", async () => {
		await openHub("waiting");
		expect(viewDraw()).toBeNull();
	});

	test("a stage without a draw has no button, even if another stage has one", async () => {
		await openHub("ready", "/competicion/rift-league?stage=regular");
		expect(viewDraw()).toBeNull();
	});

	test("a draw that places teams in several stages shows it in each one, with the same ceremony", async () => {
		const user = await openHub(
			"ready",
			"/competicion/rift-league?stage=regular",
			"en-US",
			["regular", "playoffs"],
		);
		await user.click(viewDraw() as HTMLElement);
		expect(
			screen.getByRole("dialog", { name: "Draw rift-league playoffs close" }),
		).toBeTruthy();
	});

	test("the Bracket tab shows it too", async () => {
		await openHub(
			"ready",
			"/competicion/rift-league?stage=playoffs&view=bracket",
		);
		expect(screen.getByRole("radio", { name: "Bracket" })).toHaveProperty(
			"checked",
			true,
		);
		expect(viewDraw()).toBeTruthy();
	});

	test("Spanish text", async () => {
		await openHub("ready", "/competicion/rift-league?stage=playoffs", "es-ES");
		expect(screen.getByRole("button", { name: "Ver sorteo" })).toBeTruthy();
	});
});
