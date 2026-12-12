import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { AdvanceControls } from "../src/renderer/competition/advance-controls";
import type { SeasonOverview } from "../src/renderer/competition/season";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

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
