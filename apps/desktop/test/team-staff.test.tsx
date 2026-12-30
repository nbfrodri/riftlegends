import { ROLES, type StaffPositions } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StaffRows } from "../src/renderer/database/staff-rows";
import { type Member, staffRows } from "../src/renderer/database/staff-table";
import { TeamStaff } from "../src/renderer/database/team-staff";
import { realDatabase } from "./real-database";
import { hostCore, renderWithCore } from "./season-core";

// Plan 29, U5 (#1935): the staff of a team as people. The head coach first,
// the rest in rows and the position coaches in a strip of five.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const everyone = staffRows(realDatabase());
const team = (everyone[0] as Member).team as string;
/** Twelve people of the team, enough for every post. */
const people = everyone.slice(0, 12).map((person) => ({ ...person, team }));
const person = (index: number) => people[index] as Member;
const id = (index: number) => person(index).id;

const nobody: StaffPositions = { analysts: [], positionalCoaches: {} };
const everyPost: StaffPositions = {
	headCoach: id(0),
	assistantCoach: id(1),
	analysts: [id(2), id(3), id(4)],
	positionalCoaches: {
		top: id(5),
		jungle: id(6),
		mid: id(7),
		bot: id(8),
		support: id(9),
	},
	psychologist: id(10),
	sportingDirector: id(11),
};

async function show(
	posts: StaffPositions,
	members: Member[],
	{
		locale = "en-US",
		View = TeamStaff,
	}: { locale?: string; View?: typeof TeamStaff | typeof StaffRows } = {},
) {
	const onStaff = vi.fn();
	await renderWithCore(
		<View
			team={team}
			members={members}
			positions={{ [team]: posts }}
			onStaff={onStaff}
		/>,
		hostCore(),
		locale,
	);
	return { onStaff, user: userEvent.setup() };
}

const cardOf = (index: number) =>
	screen.getByRole("button", {
		name: new RegExp(`^${person(index).name}\\b`),
	});

const words = {
	"en-US": {
		head: "Head coach",
		assistant: "Assistant coach",
		analyst: "Analyst",
		coaches: "Position coaches",
		psychologist: "Psychologist",
		director: "Sporting director",
		empty: "Not hired",
		unassigned: /^Unassigned\. Known role:/,
		none: "This team has no staff",
		areas: ["Draft", "Tactics", "Management", "Development", "Mentality"],
	},
	"es-ES": {
		head: "Head coach",
		assistant: "Assistant coach",
		analyst: "Analista",
		coaches: "Coaches de posición",
		psychologist: "Psicólogo",
		director: "Director deportivo",
		empty: "Sin contratar",
		unassigned: /^Sin puesto\. Rol conocido:/,
		none: "Este equipo no tiene staff",
		areas: ["Draft", "Táctica", "Gestión", "Desarrollo", "Mentalidad"],
	},
};

describe.each(["en-US", "es-ES"] as const)("team page, %s", (locale) => {
	const text = words[locale];

	it("shows each person with their post, their level in it and their areas", async () => {
		await show(
			{ ...nobody, headCoach: id(0), assistantCoach: id(1) },
			people.slice(0, 2),
			{ locale },
		);
		for (const [index, post, level] of [
			[0, text.head, person(0).levels.headCoach],
			[1, text.assistant, person(1).levels.assistantCoach],
		] as const) {
			const card = within(cardOf(index));
			expect(card.getByText(post)).toBeTruthy();
			expect(
				card.getByText(String(level), { selector: "strong" }),
			).toBeTruthy();
			for (const area of text.areas) expect(card.getByText(area)).toBeTruthy();
		}
	});

	it("says which posts are not hired, the head coach's too", async () => {
		await show({ ...nobody, analysts: [id(0)] }, people.slice(0, 1), {
			locale,
		});
		const empty = screen
			.getAllByText(text.empty)
			.map((label) => label.parentElement?.textContent);
		expect(empty).toHaveLength(10);
		for (const post of [
			text.head,
			text.assistant,
			text.psychologist,
			text.director,
		])
			expect(empty).toContain(`${post}${text.empty}`);
		expect(empty).toContain(`${text.analyst} ×2${text.empty}`);
	});

	it("says so without staff", async () => {
		await show(
			nobody,
			everyone.filter((member) => member.team !== team),
			{
				locale,
			},
		);
		expect(screen.getByText(text.none)).toBeTruthy();
		expect(screen.queryByText(text.empty)).toBeNull();
	});

	it("keeps who holds no post, with the role they are known for", async () => {
		await show({ ...nobody, headCoach: id(0) }, people.slice(0, 2), {
			locale,
		});
		const card = within(cardOf(1));
		expect(card.getByText(text.unassigned)).toBeTruthy();
		expect(
			card.getByText(String(person(1).level), { selector: "strong" }),
		).toBeTruthy();
	});

	it("shows three analysts and the five position coaches in role order", async () => {
		await show(everyPost, people, { locale });
		for (const index of [2, 3, 4])
			expect(within(cardOf(index)).getByText(text.analyst)).toBeTruthy();
		const strip = within(screen.getByRole("list", { name: text.coaches }));
		expect(
			strip
				.getAllByRole("button")
				.map((card, i) => card.textContent?.includes(person(5 + i).name)),
		).toEqual(ROLES.map(() => true));
		expect(screen.queryByText(text.empty)).toBeNull();
	});
});

describe("team page", () => {
	it("keeps the place of a position coach not hired in the strip", async () => {
		await show(
			{ ...nobody, headCoach: id(0), positionalCoaches: { mid: id(7) } },
			[person(0), person(7)],
		);
		const places = within(
			screen.getByRole("list", { name: "Position coaches" }),
		).getAllByRole("listitem");
		expect(places.map((place) => place.textContent)).toEqual([
			"TopNot hired",
			"JungleNot hired",
			expect.stringContaining(person(7).name),
			"ADCNot hired",
			"SupportNot hired",
		]);
	});

	it("opens the card of whoever is clicked", async () => {
		const { onStaff, user } = await show(everyPost, people);
		for (const index of [0, 1, 9]) {
			await user.click(cardOf(index));
			expect(onStaff).toHaveBeenLastCalledWith(person(index), cardOf(index));
		}
	});

	it("says once that the attributes are estimated", async () => {
		await show(everyPost, people);
		expect(screen.getAllByText("Estimated attributes")).toHaveLength(1);
	});

	// Decision of the user: no post says what it improves until its system
	// reads the staff (plan 29, §4).
	it("claims no improvement the game does not have yet", async () => {
		await show(everyPost, people);
		expect(
			screen.queryByText(/meta reading|training|morale|suggestions|improves/i),
		).toBeNull();
	});
});

describe("rows of the Database card", () => {
	const rows = () =>
		screen.getAllByRole("listitem").map((row) => row.textContent);

	it("lists only who is there, with post and level, and opens the card", async () => {
		const { onStaff, user } = await show(
			{ ...nobody, headCoach: id(0), analysts: [id(2)] },
			[person(0), person(1), person(2)],
			{ View: StaffRows },
		);
		expect(rows()).toEqual([
			expect.stringMatching(
				`${person(0).name}.*Head coach${person(0).levels.headCoach}`,
			),
			expect.stringMatching(
				`${person(2).name}.*Analyst${person(2).levels.analyst}`,
			),
			expect.stringMatching(`${person(1).name}.*Unassigned${person(1).level}`),
		]);
		await user.click(cardOf(2));
		expect(onStaff).toHaveBeenCalledWith(person(2), cardOf(2));
	});

	it("shows the whole name of a row on hover and on keyboard focus", async () => {
		const { user } = await show({ ...nobody, headCoach: id(0) }, [person(0)], {
			View: StaffRows,
		});
		const { name } = person(0);
		await user.tab();
		expect(document.activeElement).toBe(cardOf(0));
		expect((await screen.findByRole("tooltip")).textContent).toBe(name);
		await user.tab();
		expect(screen.queryByRole("tooltip")).toBeNull();
		await user.hover(screen.getByText(name));
		expect((await screen.findByRole("tooltip")).textContent).toBe(name);
	});

	it("takes no room without staff", async () => {
		await show(nobody, [], { View: StaffRows });
		expect(screen.queryByRole("list")).toBeNull();
	});
});
