import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { StageDrawCeremony } from "../src/renderer/competition/draw/stage-draw-ceremony";
import type { CoreApi } from "../src/shared/bridge";
import { hostCore, renderWithCore } from "./season-core";

// Plan 33 (#713): the ceremony reads `competition.draw` of a real tournament
// and ends with the result the hub shows (SV13).

vi.setConfig({ testTimeout: 120_000 });

afterEach(() => {
	cleanup();
	window.history.replaceState(null, "", "/");
});

async function tournament(preset: string) {
	const api: CoreApi = hostCore();
	const opened = await api.open("season");
	if (!opened.ok) throw new Error("no session");
	const { sessionId } = opened;
	let position = 0;
	const created = await api.send({
		v: CONTRACT_VERSION,
		kind: "tournament.create",
		sessionId,
		expectedPosition: position,
		payload: { year: 2026, seed: 7, format: { kind: "preset", preset } },
	});
	if (!created.ok) throw new Error(JSON.stringify(created.error));
	position = created.position;
	const query = async (kind: string, params: object) =>
		api.query({ v: CONTRACT_VERSION, kind, sessionId, params } as never);
	/** Plays day after day until `ready` answers true. */
	const playUntil = async (ready: () => Promise<boolean>) => {
		while (!(await ready())) {
			const overview = await query("season.overview", {});
			const day = overview.ok
				? (overview.view as { day: number | null }).day
				: null;
			if (day === null) throw new Error("the season ended first");
			const played = await api.send({
				v: CONTRACT_VERSION,
				kind: "season.playDay",
				sessionId,
				expectedPosition: position,
				payload: { day },
			});
			if (!played.ok) throw new Error(JSON.stringify(played.error));
			position = played.position;
		}
	};
	return { api, sessionId, query, playUntil };
}

async function ceremony(
	api: CoreApi,
	sessionId: number,
	competition: string,
	stage: string,
) {
	const onClose = vi.fn();
	await renderWithCore(
		<StageDrawCeremony
			sessionId={sessionId}
			competition={competition}
			stage={stage}
			end="close"
			onClose={onClose}
		/>,
		api,
		"en-US",
		"real",
	);
	return { onClose, user: userEvent.setup() };
}

test("First Stand: skipping leaves the groups of the stages", async () => {
	const { api, sessionId, query } = await tournament("first-stand");
	const { user, onClose } = await ceremony(
		api,
		sessionId,
		"first-stand",
		"groupA",
	);
	const dialog = await screen.findByRole("dialog", {
		name: "Group draw, First Stand",
	});
	const box = within(dialog);
	expect(box.getByText("8 teams to draw")).toBeTruthy();
	await user.click(box.getByRole("button", { name: "Skip" }));
	const database = await query("content.database", { content: "real" });
	const names = new Map(
		(database.ok
			? (database.view as { teams: { id: string; name: string }[] }).teams
			: []
		).map(({ id, name }) => [id, name]),
	);
	for (const [stage, group] of [
		["groupA", "Group A"],
		["groupB", "Group B"],
	] as const) {
		const standings = await query("competition.standings", {
			competition: "first-stand",
			stage,
		});
		const rows = standings.ok
			? (standings.view as { rows: { team: string }[] }).rows.map(({ team }) =>
					names.get(team),
				)
			: [];
		const placed = within(box.getByRole("list", { name: group }))
			.getAllByRole("listitem")
			.map((item) => item.getAttribute("aria-label"));
		expect(new Set(placed)).toEqual(new Set(rows));
	}
	await user.click(box.getByRole("button", { name: "Close" }));
	expect(onClose).toHaveBeenCalledOnce();
});

test("MSI: the bracket draw names its tiers and its first-round series", async () => {
	const { api, sessionId, query, playUntil } = await tournament("msi");
	await playUntil(
		async () =>
			(
				await query("competition.draw", {
					competition: "msi",
					stage: "bracket",
				})
			).ok,
	);
	const { user } = await ceremony(api, sessionId, "msi", "bracket");
	const dialog = await screen.findByRole("dialog", {
		name: "Bracket draw, MSI",
	});
	const box = within(dialog);
	await waitFor(() =>
		expect(box.getByRole("region", { name: "Tiers" })).toBeTruthy(),
	);
	expect(box.getByText(/^Tiered draw: 1 against 4, 2 against 3/)).toBeTruthy();
	await user.click(box.getByRole("button", { name: "Next" }));
	expect(box.getByRole("status").textContent).toMatch(
		/^Tier 1: .+, to Upper round 1, series [1-4]$/,
	);
	await user.click(box.getByRole("button", { name: "Skip" }));
	expect(
		box.getAllByRole("list", {
			name: /^Upper round 1, series [1-4]: .+ against .+$/,
		}),
	).toHaveLength(4);
	expect(box.queryByText("To be drawn")).toBeNull();
});

/** Plays the Worlds preset until `competition.draw` answers for the stage. */
async function worldsDraw(stage: string, title: string) {
	const { api, sessionId, query, playUntil } = await tournament("worlds");
	await playUntil(
		async () =>
			(await query("competition.draw", { competition: "worlds", stage })).ok,
	);
	const { user } = await ceremony(api, sessionId, "worlds", stage);
	const dialog = await screen.findByRole("dialog", {
		name: `Bracket draw: ${title}, Worlds`,
	});
	const box = within(dialog);
	await waitFor(() => expect(box.getByRole("button", { name: "Next" })));
	return { box, user };
}

test("Worlds play-in (#717): one tier of four into the two series of its first round", async () => {
	const { box, user } = await worldsDraw("playin", "Play-in");
	expect(box.getByRole("region", { name: "Tiers" })).toBeTruthy();
	expect(box.getByRole("list", { name: "Tier 1" })).toBeTruthy();
	expect(box.getByText("Random pairings between the teams")).toBeTruthy();
	await user.click(box.getByRole("button", { name: "Next" }));
	expect(box.getByRole("status").textContent).toMatch(
		/^Tier 1: .+, to Upper round 1, series 1$/,
	);
	await user.click(box.getByRole("button", { name: "Skip" }));
	expect(
		box.getAllByRole("list", {
			name: /^Upper round 1, series [12]: .+ against .+$/,
		}),
	).toHaveLength(2);
});

test("Worlds Swiss (#717): four pots of four into the eight series of round 1", async () => {
	const { box, user } = await worldsDraw("swiss", "Swiss");
	const pots = box.getByRole("region", { name: "Pots" });
	for (const n of [1, 2, 3, 4])
		expect(
			within(pots)
				.getByRole("list", { name: `Pot ${n}` })
				.querySelectorAll("[data-team]"),
		).toHaveLength(4);
	expect(box.queryByText(/Tier/)).toBeNull();
	expect(
		box.getByText(
			/^Pot draw: 1 against 4, 2 against 3\. No same-region pairings$/,
		),
	).toBeTruthy();
	await user.click(box.getByRole("button", { name: "Next" }));
	expect(box.getByRole("status").textContent).toMatch(
		/^Pot 1: .+, to Round 1, series 1$/,
	);
	await user.click(box.getByRole("button", { name: "Skip" }));
	expect(
		box.getAllByRole("list", {
			name: /^Round 1, series [1-8]: .+ against .+$/,
		}),
	).toHaveLength(8);
	expect(box.queryByText("To be drawn")).toBeNull();
});
