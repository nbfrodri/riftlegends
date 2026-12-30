import { CONTRACT_VERSION, type CoreError } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import {
	focusManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test, vi } from "vitest";
import { CareerSessionProvider } from "../src/renderer/careers/career-session";
import {
	CoreErrorMessage,
	CoreProvider,
	createQueryClient,
	useCoreCommand,
	useCoreQueries,
	useCoreQuery,
	useFacts,
} from "../src/renderer/core";
import type { CoreApi, CoreFact } from "../src/shared/bridge";

afterEach(cleanup);

test.each([
	["no error", undefined],
	["an error without core details", new Error("Request failed")],
])("shows the generic core message with %s", async (_case, error) => {
	const i18n = await createI18n("en-US");
	render(
		<I18nextProvider i18n={i18n}>
			<CoreErrorMessage error={error} />
		</I18nextProvider>,
	);

	expect(screen.getByRole("alert").textContent).toBe(
		"The core failed to handle the command. Try again.",
	);
});

/** An in-memory core with the debug catalog. */
function fakeCore() {
	const listeners = new Set<(facts: readonly CoreFact[]) => void>();
	let count = 0;
	let failure: CoreError | null = null;
	const api = {
		open: vi.fn(async () => ({ ok: true as const, sessionId: 1 })),
		send: vi.fn(async () => {
			if (failure) return { ok: false as const, error: failure };
			count += 1;
			const facts = [{ type: "debug.ticked", position: count - 1, count }];
			for (const listener of [...listeners]) listener(facts);
			return { ok: true as const, position: count, facts };
		}),
		end: async () => ({ ok: true as const }),
		query: vi.fn(async () =>
			failure
				? { ok: false as const, error: failure }
				: { ok: true as const, view: { count } },
		),
		subscribe: (listener: (facts: readonly CoreFact[]) => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	} satisfies CoreApi;
	const emit = (facts: readonly CoreFact[]) => {
		for (const listener of [...listeners]) listener(facts);
	};
	return {
		api,
		listeners,
		emit,
		fail: (error: CoreError | null) => {
			failure = error;
		},
	};
}

async function renderWithCore(
	ui: ReactNode,
	api: CoreApi,
	locale = "en-US",
	client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	}),
) {
	const i18n = await createI18n(locale);
	const view = render(ui, {
		wrapper: ({ children }) => (
			<I18nextProvider i18n={i18n}>
				<QueryClientProvider client={client}>
					<CoreProvider api={api}>{children}</CoreProvider>
				</QueryClientProvider>
			</I18nextProvider>
		),
	});
	return { ...view, i18n };
}

const countQuery = {
	v: CONTRACT_VERSION,
	kind: "debug.count",
	sessionId: 1,
	params: {},
} as const;

function RosterViews({ sessionId }: { sessionId: number }) {
	const base = { v: CONTRACT_VERSION, sessionId } as const;
	useCoreQuery(
		{ ...base, kind: "series.options", params: { content: "fictional" } },
		{ affectedBy: () => false },
	);
	useCoreQuery(
		{ ...base, kind: "content.database", params: { content: "fictional" } },
		{ affectedBy: () => false },
	);
	useCoreQueries([
		{ ...base, kind: "team.profile", params: { team: "forge" } },
	]);
	return null;
}

test("only career roster views refresh as players move or get a year older", async () => {
	const { api, emit } = fakeCore();
	await renderWithCore(
		<>
			<CareerSessionProvider
				session={1}
				date="2026-01-01"
				year={2026}
				content="fictional"
			>
				<RosterViews sessionId={1} />
			</CareerSessionProvider>
			<RosterViews sessionId={2} />
			<RosterViews sessionId={3} />
		</>,
		api,
		"en-US",
		createQueryClient(),
	);
	expect(api.query).toHaveBeenCalledTimes(9);
	for (const fact of [
		{ type: "market.transferred", from: "forge", to: "shoal" },
		{ type: "market.transferred", from: "shoal", to: null },
		{ type: "market.transferred", from: null, to: "forge" },
		{ type: "contract.expired", team: "forge" },
		{ type: "players.retired", players: [{ player: "forge-top" }] },
		{ type: "players.developed", players: [{ player: "forge-top" }] },
	]) {
		api.query.mockClear();
		await act(async () =>
			emit([{ ...fact, player: "forge-top", position: 1 }]),
		);
		expect(api.query).toHaveBeenCalledTimes(3);
		for (const kind of ["series.options", "content.database", "team.profile"])
			expect(api.query).toHaveBeenCalledWith(
				expect.objectContaining({ sessionId: 1, kind }),
			);
	}
	// The staff is only in the database view.
	for (const type of ["staff.signed", "staff.assigned", "staff.promoted"]) {
		api.query.mockClear();
		await act(async () => emit([{ type, person: "ana", position: 1 }]));
		expect(api.query.mock.calls).toEqual([
			[expect.objectContaining({ sessionId: 1, kind: "content.database" })],
		]);
	}
	// It also has ages, last year's changes and the peaks the user knows.
	for (const type of ["season.created", "career.sacked"]) {
		api.query.mockClear();
		await act(async () => emit([{ type, position: 1 }]));
		expect(api.query).toHaveBeenCalledWith(
			expect.objectContaining({ sessionId: 1, kind: "content.database" }),
		);
	}
});

function Counter({ enabled = true }: { enabled?: boolean }) {
	const count = useCoreQuery(countQuery, {
		enabled,
		affectedBy: (fact) => fact.type === "debug.ticked",
	});
	if (count.error) return <CoreErrorMessage error={count.error} />;
	return <output>{count.data?.count ?? "…"}</output>;
}

async function cachedCounter(client = createQueryClient()) {
	const core = fakeCore();
	const view = await renderWithCore(<Counter />, core.api, "en-US", client);
	await screen.findByText("0");
	const key = ["core", 1, "debug.count", {}];
	return { ...core, ...view, client, key };
}

test("a fact invalidates an inactive view and only remount fetches it", async () => {
	const { api, client, key, rerender, listeners, unmount } =
		await cachedCounter();
	expect(listeners.size).toBe(1);
	rerender(null);
	expect(client.getQueryData(key)).toEqual({ count: 0 });
	await api.send();
	expect(client.getQueryState(key)?.isInvalidated).toBe(true);
	expect(api.query).toHaveBeenCalledTimes(1);
	rerender(<Counter />);
	await screen.findByText("1");
	expect(api.query).toHaveBeenCalledTimes(2);
	unmount();
	expect(listeners.size).toBe(0);
});

test("focus does not refetch even a stale view", async () => {
	const { api, client, key } = await cachedCounter();
	await client.invalidateQueries({ queryKey: key, refetchType: "none" });
	try {
		await act(async () => {
			focusManager.setFocused(false);
			focusManager.setFocused(true);
		});
		expect(api.query).toHaveBeenCalledTimes(1);
	} finally {
		focusManager.setFocused(undefined);
	}
});

test("unrelated facts leave active and inactive views fresh", async () => {
	const { api, emit, client, key, rerender } = await cachedCounter();
	const unrelated = [{ type: "debug.other", position: 0 }];
	act(() => emit(unrelated));
	rerender(null);
	emit(unrelated);
	expect(client.getQueryState(key)?.isInvalidated).toBe(false);
	rerender(<Counter />);
	expect(screen.getByText("0")).toBeTruthy();
	expect(api.query).toHaveBeenCalledTimes(1);
});

function pendingCounter() {
	const core = fakeCore();
	let finish!: () => void;
	core.api.query.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				finish = () => resolve({ ok: true, view: { count: 0 } });
			}),
	);
	return { ...core, finish: () => finish() };
}

test("a fact during the first request supersedes the pending response", async () => {
	const { api, finish } = pendingCounter();
	await renderWithCore(<Counter />, api);
	await act(async () => {
		await api.send();
		finish();
	});
	expect(api.query).toHaveBeenCalledTimes(2);
	await screen.findByText("1");
});

test("a late first response cannot clear an inactive view's invalidation", async () => {
	const { api, finish } = pendingCounter();
	const client = createQueryClient();
	const { rerender } = await renderWithCore(<Counter />, api, "en-US", client);
	const key = ["core", 1, "debug.count", {}];
	rerender(null);
	await api.send();
	await act(async () => finish());
	expect(client.getQueryState(key)?.isInvalidated).toBe(true);
	expect(client.getQueryData(key)).toBeUndefined();
	expect(api.query).toHaveBeenCalledTimes(1);
	rerender(<Counter />);
	await screen.findByText("1");
	expect(api.query).toHaveBeenCalledTimes(2);
});

test("a disabled view waits for enablement after a fact", async () => {
	const { api, rerender } = await cachedCounter();
	rerender(<Counter enabled={false} />);
	await act(async () => {
		await api.send();
	});
	expect(api.query).toHaveBeenCalledTimes(1);
	rerender(<Counter />);
	await screen.findByText("1");
	expect(api.query).toHaveBeenCalledTimes(2);
});

test("a collected view fetches again on mount", async () => {
	const client = createQueryClient();
	client.setQueryDefaults(["core"], { gcTime: 0 });
	const { api, rerender, key } = await cachedCounter(client);
	rerender(null);
	await waitFor(() => expect(client.getQueryState(key)).toBeUndefined());
	rerender(<Counter />);
	await screen.findByText("0");
	expect(api.query).toHaveBeenCalledTimes(2);
});

test("changing clubs refreshes the staff posts of the career's database (#1440)", async () => {
	const { api, emit } = fakeCore();
	await renderWithCore(
		<CareerSessionProvider
			session={1}
			date="2026-01-01"
			year={2026}
			content="fictional"
		>
			<RosterViews sessionId={1} />
		</CareerSessionProvider>,
		api,
		"en-US",
		createQueryClient(),
	);
	api.query.mockClear();
	await act(async () =>
		emit([{ type: "career.offerAccepted", position: 0, to: "shoal" }]),
	);
	expect(api.query).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ kind: "content.database" }),
	);
});

const snapshots = [
	["match.plan", {}, "game.started"],
	["career.headToHead", { opponent: "rival" }, "competition.seriesRecorded"],
	["career.headToHead", { opponent: "rival" }, "season.created"],
	["career.headToHead", { opponent: "rival" }, "career.offerAccepted"],
	["team.profile", { team: "rival" }, "season.created"],
	["career.trajectory", {}, "season.created"],
	// The years as a starter grow with each series, not only with each title.
	["career.playerHonours", { player: "a" }, "competition.seriesRecorded"],
	["career.playerHonours", { player: "a" }, "competition.stageFinished"],
	["career.playerHonours", { player: "a" }, "season.created"],
	["career.titles", {}, "competition.stageFinished"],
	["career.history", { year: 2026 }, "competition.stageFinished"],
	["career.playerCareer", { player: "a" }, "competition.seriesRecorded"],
	["career.playerCareer", { player: "a" }, "market.transferred"],
	["career.teamHistory", { team: "a" }, "competition.stageFinished"],
	["career.teamHistory", { team: "a" }, "staff.assigned"],
	["career.overview", {}, "season.created"],
	["career.overview", {}, "player.requested"],
	["career.overview", {}, "player.requestResolved"],
	// Who left is no longer among the user's new residents.
	["career.overview", {}, "market.transferred"],
	["career.overview", {}, "contract.released"],
	["career.overview", {}, "contract.expired"],
	["career.overview", {}, "players.retired"],
	["career.manager", { team: "rival" }, "career.managerHired"],
	["career.manager", { team: "rival" }, "season.created"],
	["career.managerNews", {}, "competition.seriesRecorded"],
	["career.news", {}, "market.offerMade"],
	["career.newsSeason", {}, "season.dayPlayed"],
	["career.offers", {}, "career.offerDeclined"],
	["career.waitingMail", {}, "player.requested"],
	["career.waitingMail", {}, "career.offerDeclined"],
	["career.finances", {}, "contract.renewed"],
	["career.finances", {}, "contract.expired"],
	["career.finances", {}, "contract.released"],
	["career.finances", {}, "market.offerMade"],
	["career.finances", {}, "market.transferred"],
	["career.finances", {}, "staff.signed"],
	["career.finances", {}, "contract.released"],
	["market.overview", {}, "season.dayPlayed"],
	["market.overview", {}, "contract.released"],
	["market.players", {}, "market.listed"],
	["market.players", {}, "staff.assigned"],
	["market.staff", {}, "contract.released"],
	["market.appraisal", { player: "ana" }, "staff.released"],
	["market.outlook", { player: "ana" }, "market.transferred"],
	[
		"market.quote",
		{ player: "ana", fee: 0, salary: 1, years: 1 },
		"market.offerAnswered",
	],
	["market.negotiations", {}, "market.offerMade"],
	["market.closed", {}, "market.offerAnswered"],
	["market.moves", {}, "contract.expired"],
	["market.opinions", { player: "ana" }, "player.requested"],
	["competition.draw", { competition: "c", stage: "s" }, "season.created"],
	["season.overview", {}, "season.created"],
	// What of the market stops the career changes with each deal (#1743).
	["season.overview", {}, "market.offerMade"],
	["season.overview", {}, "market.transferred"],
	["season.overview", {}, "contract.released"],
	["season.overview", {}, "player.requestResolved"],
] as const;

function Snapshot({ query }: { query: (typeof snapshots)[number] }) {
	const [kind, params] = query;
	useCoreQuery({ ...countQuery, kind, params }, { affectedBy: () => false });
	return null;
}

test.each(
	snapshots.map((query) => ({ query, kind: query[0], type: query[2] })),
)(
	"$kind refreshes a cached snapshot on remount after $type",
	async ({ query, type }) => {
		const core = fakeCore();
		const client = createQueryClient();
		const { rerender } = await renderWithCore(
			<Snapshot query={query} />,
			core.api,
			"en-US",
			client,
		);
		await act(async () => {});
		rerender(null);
		core.emit([{ type, position: 0 }]);
		rerender(<Snapshot query={query} />);
		expect(core.api.query).toHaveBeenCalledTimes(2);
	},
);

function PlayedSeries({ series }: { series: string }) {
	const summary = useCoreQuery(
		{ ...countQuery, kind: "season.seriesSummary", params: { series } },
		{ affectedBy: () => false },
	);
	const [game] = useCoreQueries([
		{ ...countQuery, kind: "season.matchView", params: { series, game: 1 } },
	]);
	const end = game?.data?.facts.find((fact) => fact.type === "match.ended");
	return (
		<output>
			{summary.data?.mvp?.player} / {end?.winner}
		</output>
	);
}

test("a fixture reused next season gets that season's summary and replay", async () => {
	const { api, emit } = fakeCore();
	const series = JSON.stringify(["league", "split", "round-1"]);
	let result = { year: 2026, mvp: "Alice", winner: "forge" };
	const query: CoreApi["query"] = async ({ kind }) => ({
		ok: true,
		view:
			kind === "season.seriesSummary"
				? { mvp: { player: result.mvp } }
				: { facts: [{ type: "match.ended", winner: result.winner }] },
	});
	const { rerender } = await renderWithCore(
		<PlayedSeries series={series} />,
		{ ...api, query },
		"en-US",
		createQueryClient(),
	);
	await screen.findByText("Alice / forge");
	rerender(null);
	result = { year: 2027, mvp: "Bob", winner: "shoal" };
	emit([{ type: "season.created", position: 1, year: result.year }]);
	rerender(<PlayedSeries series={series} />);
	await screen.findByText("Bob / shoal");
});

function Brackets() {
	useCoreQueries([
		{
			...countQuery,
			kind: "competition.bracket",
			params: { competition: "c", stage: "s" },
		},
	]);
	return null;
}

test("a cached schedule bracket stays mutable after a batch read", async () => {
	const core = fakeCore();
	const client = createQueryClient();
	const { unmount } = await renderWithCore(
		<Brackets />,
		core.api,
		"en-US",
		client,
	);
	await act(async () => {});
	const [entry] = client.getQueryCache().getAll();
	act(() => core.emit([{ type: "competition.seriesRecorded", position: 0 }]));
	expect(core.api.query).toHaveBeenCalledTimes(2);
	expect(entry?.getObserversCount()).toBe(1);
	unmount();
});

test("a query refetches when a fact affects its view (R2)", async () => {
	const core = fakeCore();
	await renderWithCore(<Counter />, core.api);
	expect(await screen.findByText("0")).toBeTruthy();
	expect(core.api.query).toHaveBeenCalledTimes(1);

	act(() => core.emit([{ type: "debug.other", position: 0 }]));
	await act(async () => {});
	expect(core.api.query).toHaveBeenCalledTimes(1);

	await act(async () => {
		await core.api.send();
	});
	expect(await screen.findByText("1")).toBeTruthy();
	expect(core.api.query).toHaveBeenCalledTimes(2);
});

function Listener(props: { onFacts: (facts: readonly CoreFact[]) => void }) {
	useFacts(props.onFacts);
	return null;
}

test("useFacts hands every batch of facts to its listener", async () => {
	const core = fakeCore();
	const seen: unknown[] = [];
	const { unmount } = await renderWithCore(
		<Listener onFacts={(facts) => seen.push(facts)} />,
		core.api,
	);
	const facts = [{ type: "debug.ticked", position: 0, count: 1 }];
	act(() => core.emit(facts));
	unmount();
	act(() => core.emit(facts));
	expect(seen).toEqual([facts]);
});

function Ticker() {
	const tick = useCoreCommand("debug");
	return (
		<>
			<button
				type="button"
				onClick={() =>
					tick.mutate({
						v: CONTRACT_VERSION,
						kind: "debug.tick",
						sessionId: 1,
						expectedPosition: 0,
						payload: {},
					})
				}
			>
				tick
			</button>
			{tick.data && <output>{tick.data.position}</output>}
			{tick.error && <CoreErrorMessage error={tick.error} />}
		</>
	);
}

test("without a network, queries and commands still reach the core (#1947)", async () => {
	const { api } = fakeCore();
	const { rerender } = await renderWithCore(
		null,
		api,
		"en-US",
		createQueryClient(),
	);
	try {
		// What the browser fires when the network drops with the app open.
		window.dispatchEvent(new Event("offline"));
		rerender(
			<>
				<Counter />
				<Ticker />
			</>,
		);
		await screen.findByText("0");
		await userEvent.click(screen.getByRole("button", { name: "tick" }));
		await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
	} finally {
		window.dispatchEvent(new Event("online"));
	}
});

test("a command resolves with the core's response", async () => {
	const core = fakeCore();
	await renderWithCore(<Ticker />, core.api);
	await userEvent.click(screen.getByRole("button", { name: "tick" }));
	expect(await screen.findByText("1")).toBeTruthy();
});

test("a core error shows its translated text (R3)", async () => {
	const core = fakeCore();
	core.fail({ code: "core-timeout", params: {} });
	const { i18n } = await renderWithCore(<Ticker />, core.api);
	await userEvent.click(screen.getByRole("button", { name: "tick" }));
	expect((await screen.findByRole("alert")).textContent).toBe(
		"The core did not answer in time.",
	);

	await act(async () => {
		await i18n.changeLanguage("es");
	});
	expect(screen.getByRole("alert").textContent).toBe(
		"El núcleo no respondió a tiempo.",
	);
});

test("a failed query shows its translated error with its params", async () => {
	const core = fakeCore();
	core.fail({
		code: "contract-mismatch",
		params: { expected: 1, received: 2 },
	});
	await renderWithCore(<Counter />, core.api, "es-ES");
	expect((await screen.findByRole("alert")).textContent).toBe(
		"La interfaz y el núcleo son de versiones distintas (2 frente a 1). Reinicia el juego.",
	);
});

function Counters() {
	const [count] = useCoreQueries([countQuery]);
	if (count?.error) return <CoreErrorMessage error={count.error} />;
	return <output>{count?.data?.count ?? "…"}</output>;
}

// #1747: the app's client retried a rejection three times, about 7 s with
// nothing on screen. The core gives the same answer to the same state, so
// both hooks show it at once, with the app's own defaults.
test.each([
	["useCoreQuery", <Counter key="one" />],
	["useCoreQueries", <Counters key="many" />],
])(
	"%s shows the core's rejection at once, without asking again",
	async (_hook, ui) => {
		const core = fakeCore();
		core.fail({ code: "replay-unavailable", params: { series: "s" } });
		await renderWithCore(ui, core.api, "en-US", createQueryClient());
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(core.api.query).toHaveBeenCalledTimes(1);
	},
);
