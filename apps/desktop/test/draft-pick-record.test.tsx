import {
	CONTRACT_VERSION,
	type DraftView,
	ROLES,
} from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useRef } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CoreProvider } from "../src/renderer/core";
import type * as PickRecordModule from "../src/renderer/draft/pick-record";
import {
	type CareerRecords,
	careerRecordsFrom,
	type PickRecords,
	pickRecordsFrom,
} from "../src/renderer/draft/pick-record";
import { RolesScreen } from "../src/renderer/draft/roles-screen";
import {
	DraftSessionProvider,
	useDraftSession,
} from "../src/renderer/draft/session";
import type { CoreApi } from "../src/shared/bridge";
import { namedDraft, renderWithDraftCore, sideChoiceFor } from "./draft-core";

// The records the Roles screen reads; the season query is tested apart below.
const store = vi.hoisted(() => ({
	records: null as PickRecords | null,
	career: null as CareerRecords | null,
	listeners: new Set<() => void>(),
}));
const setRecords = (
	records: PickRecords | null,
	career: CareerRecords | null = null,
) => {
	store.records = records;
	store.career = career;
	for (const listener of store.listeners) listener();
};
vi.mock("../src/renderer/draft/pick-record", async (original) => {
	const real = await original<typeof PickRecordModule>();
	const { useSyncExternalStore } = await import("react");
	return {
		...real,
		usePickRecords: () =>
			useSyncExternalStore(
				(listener) => {
					store.listeners.add(listener);
					return () => store.listeners.delete(listener);
				},
				() => store.records,
			),
		useCareerRecords: () =>
			useSyncExternalStore(
				(listener) => {
					store.listeners.add(listener);
					return () => store.listeners.delete(listener);
				},
				() => store.career,
			),
	};
});
const { usePickRecords, useCareerRecords: realCareerRecords } =
	await vi.importActual<typeof PickRecordModule>(
		"../src/renderer/draft/pick-record",
	);

vi.mock("../src/renderer/sound", () => ({
	playSound: vi.fn(),
	preloadSounds: vi.fn(),
}));

afterEach(() => {
	cleanup();
	setRecords(null);
	vi.restoreAllMocks();
});

/**
 * Starts a Bo1 with the AI on both sides, Shoal on red, and drafts until
 * Shoal assigns roles.
 */
function Driver() {
	const { view, options, send, setMine } = useDraftSession();
	const busy = useRef(false);
	useEffect(() => {
		if (busy.current) return;
		busy.current = true;
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		const step = async () => {
			if (!view) {
				const [a, b] = options.teams.map((team) => team.id);
				const ok = await send("series.start", {
					teams: [a, b],
					format: "bo1",
					fearless: "soft",
					timer: false,
					pool: options.pool,
					seed: 8,
					ai: ["coach", "coach"],
				});
				if (ok) setMine("shoal");
			} else if (
				view.phase !== "result" &&
				(view.phase !== "roles" || view.turn?.team !== "shoal")
			) {
				const side = sideChoiceFor(view, "shoal", "red");
				if (side) await send("side.choose", side);
				else await send("draft.ai", {});
			}
			busy.current = false;
		};
		void step();
	});
	return null;
}

/** The Roles screen of Shoal (red), with Forge's lineup already assigned. */
async function renderRoles(locale = "en-US") {
	const core = await renderWithDraftCore(
		<DraftSessionProvider>
			<Driver />
			<RolesScreen />
		</DraftSessionProvider>,
		locale,
		undefined,
		namedDraft,
	);
	await screen.findByRole("button", { name: /^Confirm|^Confirmar/ });
	const response = await core.api.query({
		v: CONTRACT_VERSION,
		sessionId: 1,
		kind: "draft.view",
		params: {},
	});
	if (!response.ok) throw new Error("Missing draft");
	return response.view as DraftView;
}

/**
 * Shoal's picks have records except the fifth; Shoal's top has played the
 * first two picks; every Forge champion is 3-3 and Forge's top 2-0 with his.
 */
function recordsFor(view: DraftView) {
	const [first, second, , , fifth] = view.red.picks as string[];
	const rival = ROLES.map((role) => view.blue.roles?.[role] ?? "");
	return pickRecordsFrom({
		champions: [
			...view.red.picks
				.filter((champion) => champion !== fifth)
				.map((champion, i) => ({ champion, won: 10 + i, lost: 2 })),
			...rival.map((champion) => ({ champion, won: 3, lost: 3 })),
		],
		players: [
			{ player: "shoal-top", champion: first as string, won: 5, lost: 1 },
			{ player: "shoal-top", champion: second as string, won: 1, lost: 4 },
			{ player: "forge-top", champion: rival[0] as string, won: 2, lost: 0 },
		],
	});
}

const rows = (region: RegExp) =>
	within(screen.getByRole("region", { name: region })).getAllByRole("article");
const figures = (row: HTMLElement) =>
	row.querySelector("[data-pick-record]")?.textContent ?? null;
const championName = (id: string) =>
	namedDraft.champions.find((champion) => champion.id === id)?.name ?? "";
const handleOf = (row: HTMLElement) =>
	row.getAttribute("aria-label")?.split(", ")[1] ?? "";

describe("#763: the records of the competition in Roles", () => {
	test("each row of both lineups shows the champion's and the player's record", async () => {
		const view = await renderRoles();
		act(() => setRecords(recordsFor(view)));
		const own = rows(/^Shoal/);
		expect(own.map(figures)).toEqual([
			"Champion10-2, 83%Player5-1",
			"Champion11-2, 85%",
			"Champion12-2, 86%",
			"Champion13-2, 87%",
			null,
		]);
		const rival = rows(/^Forge/);
		expect(rival.map(figures)).toEqual([
			"Champion3-3, 50%Player2-0",
			...Array(4).fill("Champion3-3, 50%"),
		]);
		expect(document.body.textContent).not.toContain("0-0");
		// The numbers are hidden from the screen reader, which reads a sentence.
		const top = own[0] as HTMLElement;
		const name = championName(view.red.picks[0] as string);
		expect(
			top.querySelector("[data-pick-record]")?.getAttribute("aria-hidden"),
		).toBe("true");
		expect(
			within(top).getByText(
				`${name} in this competition: 10 wins and 2 losses, 83% win rate. ${handleOf(top)} on ${name}: 5 wins and 1 loss.`,
			),
		).toBeTruthy();
	});

	test("a swap recalculates the player's record with the new champion", async () => {
		const user = userEvent.setup();
		const view = await renderRoles();
		act(() => setRecords(recordsFor(view)));
		const swap = (row: HTMLElement) =>
			within(row).getByRole("button", { name: /^Swap/ });
		await user.click(swap(rows(/^Shoal/)[0] as HTMLElement));
		await user.click(swap(rows(/^Shoal/)[1] as HTMLElement));
		expect(
			rows(/^Shoal/)
				.map(figures)
				.slice(0, 2),
		).toEqual(["Champion11-2, 85%Player1-4", "Champion10-2, 83%"]);
	});

	test("in Spanish, with a non-breaking space before the percent sign", async () => {
		const view = await renderRoles("es-ES");
		act(() => setRecords(recordsFor(view)));
		expect(figures(rows(/Shoal/)[0] as HTMLElement)).toBe(
			"Campeón10-2, 83 %Jugador5-1",
		);
	});

	test("without records (the quick draft) the rows show none", async () => {
		await renderRoles();
		expect(document.querySelectorAll("[data-pick-record]")).toHaveLength(0);
		expect(screen.queryByText(/in this competition/)).toBeNull();
	});
});

function Probe({ series }: { series: string | null }) {
	const records = usePickRecords(1, series);
	return <output>{records ? "records" : "none"}</output>;
}

describe("#763: the records come from the season only", () => {
	async function renderProbe(series: string | null) {
		const query = vi.fn(async () => ({
			ok: true as const,
			view: { champions: [], players: [] },
		}));
		const api = {
			open: vi.fn(),
			send: vi.fn(),
			query,
			subscribe: () => () => {},
		} as unknown as CoreApi;
		const i18n = await createI18n("en-US");
		render(
			<I18nextProvider i18n={i18n}>
				<QueryClientProvider client={new QueryClient()}>
					<CoreProvider api={api}>
						<Probe series={series} />
					</CoreProvider>
				</QueryClientProvider>
			</I18nextProvider>,
		);
		return query;
	}

	test("a season series asks the core for its competition's records", async () => {
		const query = await renderProbe("lck-cup-1");
		expect(await screen.findByText("records")).toBeTruthy();
		expect(query).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: "competition.pickRecords",
				params: { series: "lck-cup-1" },
			}),
		);
	});

	test("the quick draft asks nothing", async () => {
		const query = await renderProbe(null);
		await act(async () => {});
		expect(screen.getByText("none")).toBeTruthy();
		expect(query).not.toHaveBeenCalled();
	});
});

/** Shoal's top is 41-20 with the first pick and 7-3 with the second; 0-0 with the third. */
function careerFor(view: DraftView) {
	const [first, second, third] = view.red.picks as string[];
	return careerRecordsFrom([
		{ player: "shoal-top", champion: first as string, won: 41, lost: 20 },
		{ player: "shoal-top", champion: second as string, won: 7, lost: 3 },
		{ player: "shoal-top", champion: third as string, won: 0, lost: 0 },
		{
			player: "forge-top",
			champion: view.blue.roles?.top ?? "",
			won: 3,
			lost: 0,
		},
	]);
}

describe("#764: the career record of the player with the champion in Roles", () => {
	test("each row with career games shows it, with its win rate, and none shows a 0-0", async () => {
		const view = await renderRoles();
		act(() => setRecords(recordsFor(view), careerFor(view)));
		const own = rows(/^Shoal/);
		expect(figures(own[0] as HTMLElement)).toBe(
			"Champion10-2, 83%Player5-1Career41-20, 67%",
		);
		// Without a competition record the career one still shows.
		expect(figures(own[2] as HTMLElement)).toBe("Champion12-2, 86%");
		expect(figures(rows(/^Forge/)[0] as HTMLElement)).toBe(
			"Champion3-3, 50%Player2-0Career3-0, 100%",
		);
		const name = championName(view.red.picks[0] as string);
		expect(
			within(own[0] as HTMLElement).getByText(
				new RegExp(
					`${handleOf(own[0] as HTMLElement)} on ${name} in the career: 41 wins and 20 losses, 67% win rate\\.`,
				),
			),
		).toBeTruthy();
		expect(document.body.textContent).not.toContain("0-0");
	});

	test("a swap recalculates it with the new champion, and a pair without history shows none", async () => {
		const user = userEvent.setup();
		const view = await renderRoles();
		act(() => setRecords(recordsFor(view), careerFor(view)));
		const swap = (row: HTMLElement) =>
			within(row).getByRole("button", { name: /^Swap/ });
		await user.click(swap(rows(/^Shoal/)[0] as HTMLElement));
		await user.click(swap(rows(/^Shoal/)[1] as HTMLElement));
		expect(figures(rows(/^Shoal/)[0] as HTMLElement)).toBe(
			"Champion11-2, 85%Player1-4Career7-3, 70%",
		);
		expect(figures(rows(/^Shoal/)[1] as HTMLElement)).toBe("Champion10-2, 83%");
	});

	test("with career games only, the row shows just the career line", async () => {
		const view = await renderRoles();
		act(() => setRecords(null, careerFor(view)));
		expect(figures(rows(/^Shoal/)[0] as HTMLElement)).toBe("Career41-20, 67%");
	});

	test("in Spanish", async () => {
		const view = await renderRoles("es-ES");
		act(() => setRecords(recordsFor(view), careerFor(view)));
		expect(figures(rows(/Shoal/)[0] as HTMLElement)).toBe(
			"Campeón10-2, 83\u00a0%Jugador5-1Carrera41-20, 67\u00a0%",
		);
	});
});

function CareerProbe({
	enabled,
	players,
}: {
	enabled: boolean;
	players: readonly string[];
}) {
	const records = realCareerRecords(1, enabled, players);
	return <output>{records ? `rows ${records.size}` : "none"}</output>;
}

describe("#764: the career records come from a career only", () => {
	async function renderProbe(enabled: boolean) {
		const query = vi.fn(async () => ({
			ok: true as const,
			view: [{ player: "a", champion: "x", won: 2, lost: 1 }],
		}));
		const api = {
			open: vi.fn(),
			send: vi.fn(),
			query,
			subscribe: () => () => {},
		} as unknown as CoreApi;
		const i18n = await createI18n("en-US");
		render(
			<I18nextProvider i18n={i18n}>
				<QueryClientProvider client={new QueryClient()}>
					<CoreProvider api={api}>
						<CareerProbe enabled={enabled} players={["b", "a"]} />
					</CoreProvider>
				</QueryClientProvider>
			</I18nextProvider>,
		);
		return query;
	}

	test("a career asks for the players of the two lineups", async () => {
		const query = await renderProbe(true);
		expect(await screen.findByText("rows 1")).toBeTruthy();
		expect(query).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: "career.playerRecords",
				params: { players: ["a", "b"] },
			}),
		);
	});

	test("a season without a career, or the quick draft, asks nothing", async () => {
		const query = await renderProbe(false);
		await act(async () => {});
		expect(screen.getByText("none")).toBeTruthy();
		expect(query).not.toHaveBeenCalled();
	});
});

describe("#764: the records go under the champion name", () => {
	test("in both columns they share the name's block, after it, so no name is cut", async () => {
		const view = await renderRoles();
		act(() => setRecords(recordsFor(view), careerFor(view)));
		for (const row of [...rows(/^Shoal/), ...rows(/^Forge/)]) {
			const figs = row.querySelector("[data-pick-record]");
			if (!figs) continue;
			const block = figs.parentElement as HTMLElement;
			expect(block.tagName).not.toBe("ARTICLE");
			expect(block.textContent).toContain(handleOf(row));
			const name = block.querySelector("p") as HTMLElement;
			expect(name.textContent).toBeTruthy();
			expect(
				name.compareDocumentPosition(figs) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
			expect(block.querySelector("strong")?.textContent).toBe(
				row.querySelector("strong")?.textContent,
			);
		}
	});
});
