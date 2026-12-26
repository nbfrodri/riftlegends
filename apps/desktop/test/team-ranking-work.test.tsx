import type { CareerTeamRanking } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { cleanup, render } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import type { LineProps } from "recharts";
import { afterEach, expect, test, vi } from "vitest";
import { RankingChart } from "../src/renderer/competition/team/ranking-chart";

// The chart of a long career (plan 51, U4): its work grows with the weeks, not
// with seasons × weeks. Counted, never timed.

const work = vi.hoisted(() => ({ reads: 0, animated: [] as unknown[] }));
vi.mock("recharts", async (original) => {
	const recharts = await original<typeof import("recharts")>();
	const { useCallback } = await import("react");
	return {
		...recharts,
		Line: ({ dataKey, ...props }: LineProps) => {
			work.animated.push(props.isAnimationActive);
			// Each week a line looks at, whatever it draws there.
			const counted = useCallback(
				(row: Record<string, unknown>) => {
					work.reads++;
					return typeof dataKey === "function"
						? dataKey(row)
						: row[String(dataKey)];
				},
				[dataKey],
			);
			return <recharts.Line {...props} dataKey={counted} />;
		},
	};
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

/** Few: the reads grow with them alike, and drawing them is what costs. */
const WEEKS = 5;
const career = (seasons: number): CareerTeamRanking["weeks"] =>
	Array.from({ length: seasons * WEEKS }, (_, i) => ({
		year: 2026 + Math.floor(i / WEEKS),
		week: i % WEEKS,
		place: 1 + (i % 9),
		points: 1500,
	}));
async function draw(seasons: number) {
	const i18n = await createI18n("es-ES");
	work.reads = 0;
	work.animated = [];
	render(
		<I18nextProvider i18n={i18n}>
			<RankingChart
				weeks={career(seasons)}
				size={{ width: 600, height: 300 }}
			/>
		</I18nextProvider>,
	);
	return work.reads;
}

test("four times the seasons cost four times the reads", async () => {
	const two = await draw(2);
	cleanup();
	expect(two).toBeGreaterThanOrEqual(2 * WEEKS);
	expect(await draw(8)).toBe(4 * two);
});

test("the line is told not to animate, whatever the motion setting", async () => {
	await draw(1);
	expect(new Set(work.animated)).toEqual(new Set([false]));
});

test("the dates of every week share a few formatters", async () => {
	const built = vi.spyOn(Intl, "DateTimeFormat");
	await draw(1);
	await draw(8);
	expect(built.mock.calls.length).toBeLessThanOrEqual(3);
});
