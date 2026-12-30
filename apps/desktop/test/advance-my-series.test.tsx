import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import {
	AdvanceControls,
	RunProgress,
} from "../src/renderer/competition/advance-controls";
import type { SeasonOverview } from "../src/renderer/competition/season";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);
test.each([
	["en-US", 1, "0 of 1 day"],
	["en-US", 3, "0 of 3 days"],
	["es-ES", 1, "0 de 1 día"],
	["es-ES", 3, "0 de 3 días"],
] as const)("%s: progress over %s days", async (locale, total, label) => {
	await renderInLocale(
		<RunProgress
			scope="season"
			year={2026}
			run={{
				mode: "season",
				fromDay: 1,
				day: 1,
				toDay: 1 + total,
				target: null,
			}}
		/>,
		locale,
	);
	expect(screen.getByText(label)).toBeTruthy();
	// The last day it plays, not the one after it (#2233).
	expect(screen.getByRole("progressbar").getAttribute("aria-valuetext")).toBe(
		`${locale === "es-ES" ? "Jugando el día 1 de" : "Playing day 1 of"} ${total}`,
	);
});

// Issue #1264: the own-series notice shows the two logos, not the names.

const names: Record<string, string> = { forge: "Forge", shoal: "Shoal" };
// `day: null` skips the stage target; the notice does not read the rest.
const view = { day: null, competitions: [] } as unknown as SeasonOverview;

async function renderNotice(locale: string) {
	await renderInLocale(
		<AdvanceControls
			view={view}
			scope="tournament"
			run={null}
			pending={{ series: "s1", teams: ["forge", "shoal"] }}
			busy={false}
			onStart={() => {}}
			onStop={() => {}}
			teamName={(id) => names[id] ?? id}
			onRestart={() => {}}
		/>,
		locale,
	);
	return screen.getByRole("group", {
		name: locale.startsWith("es") ? "Avance" : "Advance",
	});
}

describe("own-series notice", () => {
	test.each([
		["en-US", "Your series:", "vs"],
		["es-ES", "Tu serie:", "contra"],
	])(
		"%s: two logos named after their teams and no team name as text",
		async (locale, lead, joint) => {
			const group = await renderNotice(locale);
			const first = within(group).getByRole("img", { name: "Forge" });
			const second = within(group).getByRole("img", { name: "Shoal" });
			expect(first.dataset.tooltip).toBe("Forge");
			expect(second.dataset.tooltip).toBe("Shoal");
			const notice = first.parentElement as HTMLElement;
			expect(notice.contains(second)).toBe(true);
			expect(notice.textContent?.replace(/\s+/g, " ").trim()).toBe(
				`${lead} ${joint}`,
			);
			expect(notice.textContent).not.toMatch(/Forge|Shoal/);
		},
	);
});
