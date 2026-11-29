import type { DraftView, SeriesOptions } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CoreProvider } from "../src/renderer/core";
import {
	type PickRecords,
	pickRecordsFrom,
	usePickRecords,
} from "../src/renderer/draft/board/pick-record";
import { TeamColumn } from "../src/renderer/draft/board/team-column";
import { pacing } from "../src/renderer/draft/broadcast/pacing";
import type { CoreApi } from "../src/shared/bridge";
import { renderInLocale } from "./render-in-locale";

const animate = vi.hoisted(() => vi.fn(() => ({ complete: () => {} })));
vi.mock("motion/mini", () => ({ animate }));

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
	animate.mockClear();
});

const handles = {
	top: "Topa",
	jungle: "Jungo",
	mid: "Midra",
	bot: "Botto",
	support: "Suppy",
} as const;

const options = {
	teams: [
		{
			id: "forge",
			name: "Forge",
			seed: 1,
			coach: "forge-coach",
			players: Object.entries(handles).map(([role, handle]) => ({
				id: `forge-${role}`,
				role,
				handle,
				attributes: {},
			})),
		},
	],
	pool: [],
	positions: {},
	champions: [
		{ id: "toppy", name: "Toppy", roles: ["top"] },
		{ id: "jungy", name: "Jungy", roles: ["jungle"] },
		{ id: "fresh", name: "Fresh", roles: ["mid"] },
	],
} as unknown as SeriesOptions;

const records: PickRecords = pickRecordsFrom({
	champions: [
		{ champion: "toppy", won: 23, lost: 8 },
		{ champion: "jungy", won: 2, lost: 3 },
	],
	players: [{ player: "forge-top", champion: "toppy", won: 5, lost: 1 }],
});

let setPicks: (picks: string[]) => void = () => {};
function Harness(props: { records: PickRecords | null; picks?: string[] }) {
	const [picks, set] = useState(props.picks ?? []);
	setPicks = set;
	const team: DraftView["blue"] = { team: "forge", bans: [], picks };
	return (
		<TeamColumn
			side="blue"
			first
			team={team}
			options={options}
			current={null}
			records={props.records}
			onPlayer={() => {}}
		/>
	);
}

const rows = () =>
	within(screen.getAllByRole("list")[0] as HTMLElement).getAllByRole("button");
const lines = () => [...document.querySelectorAll("[data-pick-record]")];
const spoken = () =>
	screen.getByRole("status", { name: "Champion record" }).textContent;

describe("#763: record of the champion on lock", () => {
	test("appears in the row of the pick with the numbers only, then goes away", async () => {
		await renderInLocale(<Harness records={records} />);
		expect(lines()).toHaveLength(0);
		act(() => setPicks(["toppy"]));
		const [line] = lines();
		expect(line).toBeDefined();
		expect(rows()[0]?.contains(line as Element)).toBe(true);
		expect(line?.getAttribute("aria-hidden")).toBe("true");
		expect(line?.textContent).toBe("Champion23-8, 74%Player5-1");
		expect(line?.textContent).not.toContain("Toppy");
		expect(line?.textContent).not.toContain("Topa");
		expect(spoken()).toBe(
			"Toppy in this competition: 23 wins and 8 losses, 74% win rate. Topa on Toppy: 5 wins and 1 loss.",
		);
		expect(animate).toHaveBeenCalledTimes(1);
		await act(async () => {
			vi.advanceTimersByTime(pacing.pickRecordMs);
		});
		expect(lines()).toHaveLength(0);
		expect(spoken()).toBe("");
	});

	test("in Spanish, with a non-breaking space before the percent sign", async () => {
		await renderInLocale(<Harness records={records} />, "es-ES");
		act(() => setPicks(["toppy"]));
		expect(lines()[0]?.textContent).toBe("Campeón23-8, 74\u00a0%Jugador5-1");
		expect(
			screen.getByRole("status", { name: "Balance del campeón" }).textContent,
		).toBe(
			"Toppy en esta competición: 23 victorias y 8 derrotas, 74\u00a0% de victorias. Topa con Toppy: 5 victorias y 1 derrota.",
		);
	});

	test("without games of the player with it, only the champion's", async () => {
		await renderInLocale(<Harness records={records} picks={["toppy"]} />);
		act(() => setPicks(["toppy", "jungy"]));
		const [line] = lines();
		expect(rows()[1]?.contains(line as Element)).toBe(true);
		expect(line?.textContent).toBe("Champion2-3, 40%");
		expect(spoken()).toBe(
			"Jungy in this competition: 2 wins and 3 losses, 40% win rate.",
		);
	});

	test("without data, or without records (quick draft), nothing; never 0-0", async () => {
		await renderInLocale(<Harness records={records} />);
		act(() => setPicks(["fresh"]));
		expect(lines()).toHaveLength(0);
		expect(document.body.textContent).not.toContain("0-0");
		cleanup();
		await renderInLocale(<Harness records={null} />);
		act(() => setPicks(["toppy"]));
		expect(lines()).toHaveLength(0);
		expect(
			screen.queryByRole("status", { name: "Champion record" }),
		).toBeNull();
	});

	test("sits on a dark band fitted to the text, so it reads over light art", async () => {
		await renderInLocale(<Harness records={records} />);
		act(() => setPicks(["toppy"]));
		const line = lines()[0] as HTMLElement;
		expect(line.classList.contains("bg-panel/85")).toBe(true);
		// Over the art, out of the flow: the row keeps its height.
		expect(line.classList.contains("absolute")).toBe(true);
		expect(line.textContent).toBe("Champion23-8, 74%Player5-1");
	});

	test("picks already locked when the board mounts do not show it again", async () => {
		await renderInLocale(<Harness records={records} picks={["toppy"]} />);
		expect(lines()).toHaveLength(0);
	});

	test("with reduced motion it shows and goes away without animating", async () => {
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		vi.spyOn(media, "matches", "get").mockReturnValue(true);
		vi.spyOn(window, "matchMedia").mockReturnValue(media);
		await renderInLocale(<Harness records={records} />);
		act(() => setPicks(["toppy"]));
		expect(lines()).toHaveLength(1);
		expect(animate).not.toHaveBeenCalled();
		await act(async () => {
			vi.advanceTimersByTime(pacing.pickRecordMs);
		});
		expect(lines()).toHaveLength(0);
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
