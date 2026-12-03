import type { BoardObjective, CareerTeams } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { TeamPicker } from "../src/renderer/career/team-picker";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

// Plan 14, E2 and E3: the team picker of «Nueva carrera». The leagues with
// their logo, the teams of the chosen one and, of the chosen team, what its
// board expects in one sentence. `career.create` rejecting the team shows
// next to the picker.

afterEach(cleanup);

type League = CareerTeams["leagues"][number];
type Team = League["teams"][number];

const SPLITS = ["winter", "spring", "summer"] as const;

const placement = (
	league: string,
	target: "final" | "top4" | "playoffs" | "notLast",
	split?: (typeof SPLITS)[number],
): BoardObjective => ({
	id: split ? `${league}/${split}` : league,
	kind: "placement",
	competition: league,
	...(split && { split }),
	target,
});

const everySplit = (
	league: string,
	target: "final" | "top4" | "playoffs" | "notLast",
) => SPLITS.map((split) => placement(league, target, split));

const team = (
	id: string,
	leagueRank: number,
	leagueSize: number,
	objectives: BoardObjective[],
): Team => ({ id, name: id, leagueRank, leagueSize, objectives });

/** The largest real league has 14 teams (LPL). */
const lpl: League = {
	id: "LPL",
	teams: Array.from({ length: 14 }, (_, index) =>
		team(`LPL team ${index + 1}`, index + 1, 14, [
			...everySplit("LPL", index < 4 ? "final" : "notLast"),
			...(index < 4
				? [{ id: "qualify", kind: "qualify" as const, to: ["worlds"] }]
				: []),
		]),
	),
};

const lec: League = {
	id: "LEC",
	teams: [
		team("G2 Esports", 1, 10, [
			...everySplit("LEC", "top4"),
			{ id: "qualify", kind: "qualify", to: ["msi", "worlds"] },
		]),
		team("Fnatic", 7, 10, [
			placement("LEC", "playoffs", "winter"),
			placement("LEC", "notLast", "spring"),
			placement("LEC", "playoffs", "summer"),
		]),
	],
};

const riftLeague: League = {
	id: "rift-league",
	teams: [team("forge", 1, 8, [placement("rift-league", "final")])],
};

const leagues = [lpl, lec, riftLeague];

function Harness(props: {
	initial: string | null;
	onChange: (team: string) => void;
	error?: Parameters<typeof TeamPicker>[0]["error"];
}) {
	const [value, setValue] = useState(props.initial);
	return (
		<TeamPicker
			leagues={leagues}
			value={value}
			onChange={(id) => {
				setValue(id);
				props.onChange(id);
			}}
			error={props.error}
		/>
	);
}

async function renderPicker(
	options: {
		initial?: string | null;
		locale?: string;
		error?: Parameters<typeof TeamPicker>[0]["error"];
	} = {},
) {
	const onChange = vi.fn();
	await renderInLocale(
		<AssetsProvider api={fakeAssets().api}>
			<Harness
				initial={options.initial ?? null}
				onChange={onChange}
				error={options.error}
			/>
		</AssetsProvider>,
		options.locale,
	);
	return { onChange, user: userEvent.setup() };
}

const leagueGroup = () => screen.getByRole("radiogroup", { name: "League" });
const checkedName = (group: HTMLElement) =>
	within(group)
		.getAllByRole("radio")
		.find((radio) => (radio as HTMLInputElement).checked)
		?.closest("label")?.textContent;

describe("team picker (E2)", () => {
	test("lists the leagues with their logo, in the content's order", async () => {
		await renderPicker();
		const radios = within(leagueGroup()).getAllByRole("radio");
		expect(radios.map((radio) => radio.closest("label")?.textContent)).toEqual([
			"LPL",
			"LEC",
			"Rift League",
		]);
		// The logo is decorative: the league's name is already its text.
		expect(
			within(leagueGroup()).getAllByRole("img", { hidden: true }),
		).toHaveLength(3);
	});

	test("#1008: every league logo sits on a dark plate, so the chosen tab reads", async () => {
		await renderPicker();
		const logos = within(leagueGroup()).getAllByRole("img", { hidden: true });
		// The chosen tab is filled with the light action colour.
		for (const logo of logos)
			expect(logo.parentElement?.className).toContain("bg-canvas");
	});

	test("shows the first league's teams by rank until a team is chosen", async () => {
		await renderPicker();
		expect(checkedName(leagueGroup())).toBe("LPL");
		const teams = screen.getByRole("radiogroup", { name: "LPL teams" });
		const radios = within(teams).getAllByRole("radio");
		expect(radios).toHaveLength(14);
		expect(radios.map((radio) => radio.getAttribute("value"))).toEqual(
			lpl.teams.map(({ id }) => id),
		);
		expect(radios.some((radio) => (radio as HTMLInputElement).checked)).toBe(
			false,
		);
		expect(screen.queryByText(/The board expects/)).toBeNull();
	});

	test("opens on the league of the chosen team, with the team checked", async () => {
		await renderPicker({ initial: "Fnatic" });
		expect(checkedName(leagueGroup())).toBe("LEC");
		expect(
			screen.getByRole("radio", { name: "Fnatic" }).matches(":checked"),
		).toBe(true);
	});

	test("choosing another league chooses its first team", async () => {
		const { onChange, user } = await renderPicker({ initial: "LPL team 9" });
		await user.click(screen.getByRole("radio", { name: "LEC" }));
		expect(onChange).toHaveBeenLastCalledWith("G2 Esports");
		expect(
			screen.getByRole("radio", { name: "G2 Esports" }).matches(":checked"),
		).toBe(true);
		const board = screen.getByRole("region", {
			name: "What the board expects",
		});
		expect(board.textContent).toContain("G2 Esports");
	});

	test("works with the keyboard alone", async () => {
		const { onChange, user } = await renderPicker();
		await user.tab();
		expect(document.activeElement?.closest("[role=radiogroup]")).toBe(
			leagueGroup(),
		);
		await user.keyboard("{ArrowRight}");
		expect(checkedName(leagueGroup())).toBe("LEC");
		expect(onChange).toHaveBeenLastCalledWith("G2 Esports");
		await user.tab();
		const teams = screen.getByRole("radiogroup", { name: "LEC teams" });
		expect(document.activeElement?.closest("[role=radiogroup]")).toBe(teams);
		await user.keyboard("{ArrowDown}");
		expect(onChange).toHaveBeenLastCalledWith("Fnatic");
	});

	test("says in one sentence what the chosen team's board expects", async () => {
		const { user } = await renderPicker({ initial: "LPL team 1" });
		const board = screen.getByRole("region", {
			name: "What the board expects",
		});
		expect(board.textContent).toContain(
			"The board expects you to reach the final in every split and qualify for Worlds.",
		);
		await user.click(screen.getByRole("radio", { name: "LPL team 9" }));
		expect(board.textContent).toContain(
			"The board expects you to avoid finishing last in every split.",
		);
		await user.click(screen.getByRole("radio", { name: "LEC" }));
		await user.click(screen.getByRole("radio", { name: "G2 Esports" }));
		expect(board.textContent).toContain(
			"The board expects you to finish in the top 4 in every split and qualify for MSI or Worlds.",
		);
		await user.click(screen.getByRole("radio", { name: "Fnatic" }));
		expect(board.textContent).toContain(
			"The board expects you to reach the playoffs in the Winter Split and Summer Split and avoid finishing last in the Spring Split.",
		);
		await user.click(screen.getByRole("radio", { name: "Rift League" }));
		await user.click(screen.getByRole("radio", { name: "forge" }));
		expect(board.textContent).toContain(
			"The board expects you to reach the final in the league.",
		);
		// A screen reader hears the new sentence when the team changes.
		expect(board.getAttribute("aria-live")).toBe("polite");
	});

	test("speaks Spanish", async () => {
		const { user } = await renderPicker({
			initial: "G2 Esports",
			locale: "es-ES",
		});
		expect(screen.getByRole("radiogroup", { name: "Liga" })).toBeTruthy();
		expect(
			screen.getByRole("radiogroup", { name: "Equipos de LEC" }),
		).toBeTruthy();
		const board = screen.getByRole("region", {
			name: "Lo que espera la directiva",
		});
		expect(board.textContent).toContain(
			"La directiva espera acabar entre los cuatro primeros en todos los splits y clasificarse para MSI o Worlds.",
		);
		await user.click(screen.getByRole("radio", { name: "Fnatic" }));
		expect(board.textContent).toContain(
			"La directiva espera llegar a los playoffs en Winter Split y Summer Split y no acabar último en Spring Split.",
		);
		await user.click(screen.getByRole("radio", { name: "Liga Rift" }));
		await user.click(screen.getByRole("radio", { name: "forge" }));
		expect(board.textContent).toContain(
			"La directiva espera llegar a la final en la liga.",
		);
	});
});

describe("a team career.create rejects (E3)", () => {
	const rejected = {
		code: "invalid-format",
		params: { path: "team" },
	} as const;

	test("shows invalid-format next to the picker", async () => {
		await renderPicker({ initial: "Fnatic", error: rejected });
		const teams = screen.getByRole("radiogroup", { name: "LEC teams" });
		const message = screen.getByText(
			"That team is not in the career's content.",
		);
		expect(teams.getAttribute("aria-describedby")).toBe(message.id);
	});

	test("in Spanish too", async () => {
		await renderPicker({ initial: "Fnatic", error: rejected, locale: "es-ES" });
		expect(
			screen.getByText("Ese equipo no está en el contenido de la carrera."),
		).toBeTruthy();
	});

	test("shows nothing without an error", async () => {
		await renderPicker({ initial: "Fnatic" });
		expect(
			screen
				.getByRole("radiogroup", { name: "LEC teams" })
				.hasAttribute("aria-describedby"),
		).toBe(false);
	});
});
