import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { openMarket, rowOf } from "./open-market";

// «Comparar con» in a career starts with the user's own in that role (#2252),
// with the real core and a fictional career of four clubs.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	setViewportHeight(720);
});

type User = Awaited<ReturnType<typeof openMarket>>["user"];

const card = () => within(screen.getByRole("dialog"));

/** What a screen reader reads of an option: no crest nor photo. */
function readOut(option: HTMLElement) {
	const read = option.cloneNode(true) as HTMLElement;
	for (const hidden of read.querySelectorAll("[aria-hidden]")) hidden.remove();
	return read.textContent ?? "";
}

/** Opens the list and tells its groups, each with what its options say. */
async function groupsOf(user: User, select: HTMLElement) {
	await user.click(select);
	const list = await screen.findByRole("listbox");
	return within(list)
		.getAllByRole("group")
		.map((group) => {
			const label = group.getAttribute("aria-labelledby") ?? "";
			return {
				name: document.getElementById(label)?.textContent ?? "",
				options: within(group).getAllByRole("option").map(readOut),
			};
		});
}
const compareWith = (name = "Comparar con") =>
	card().getByRole("combobox", { name });

test("the starter comes first, once, and the keyboard reaches him first", async () => {
	const { user } = await openMarket();
	await user.click(rowOf("Tidewren"));
	const groups = await groupsOf(user, compareWith());
	expect(groups[0]?.options).toEqual(["Nadie"]);
	expect(groups[1]?.name).toBe("Tu club");
	expect(groups[1]?.options).toEqual([
		expect.stringMatching(/^KilnaraTitular \d+$/),
	]);
	const below = groups.slice(2).flatMap(({ options }) => options);
	expect(below).toContainEqual(expect.stringMatching(/^Quaybo/));
	expect(below.some((option) => option.startsWith("Kilnara"))).toBe(false);
	await user.keyboard("{ArrowDown}{Enter}");
	expect(card().getByRole("img", { name: "Retrato de Kilnara" })).toBeTruthy();
});

test("typing finds the own player where he always was", async () => {
	const { user } = await openMarket();
	await user.click(rowOf("Tidewren"));
	await user.click(compareWith());
	await user.type(
		screen.getByRole("combobox", { name: "Buscar jugador" }),
		"Kiln",
	);
	expect(
		await screen.findAllByRole("option", { name: /^Kilnara/ }),
	).toHaveLength(1);
	expect(screen.queryByText("Tu club")).toBeNull();
});

test("somebody without a club too, in English", async () => {
	const { user } = await openMarket({
		locale: "en-US",
		free: ["shoal-mid"],
		players: { "shoal-mid": { status: "free", contract: null } },
	});
	await user.click(rowOf("Tidewren"));
	const [, own] = await groupsOf(user, compareWith("Compare with"));
	expect(own?.name).toBe("Your club");
	expect(own?.options[0]).toMatch(/^KilnaraStarter \d+$/);
});

test("the only one of the club in his position has no such group", async () => {
	const { user } = await openMarket();
	await user.click(rowOf("Kilnara"));
	const groups = await groupsOf(user, compareWith());
	expect(groups.map(({ name }) => name)).not.toContain("Tu club");
});

test("the staff: who holds the post, once, before the average", async () => {
	const { user, sidebar } = await openMarket({
		coaches: { shoal: { min: 100_000, max: 200_000 } },
	});
	await user.click(sidebar.getByRole("button", { name: "Base de datos" }));
	await user.click(await screen.findByText("Staff", { selector: "label *" }));
	await user.click(await screen.findByText("shoal", { selector: "td *" }));
	const groups = await groupsOf(user, compareWith());
	expect(groups[0]?.options).toEqual(["Nadie"]);
	expect(groups[1]?.name).toBe("Tu club");
	expect(groups[1]?.options).toEqual([
		expect.stringMatching(/^AnaHead coach \d+$/),
	]);
	const below = groups.slice(2).flatMap(({ options }) => options);
	expect(below[0]).toContain("Media");
	expect(below.some((option) => option.startsWith("Ana"))).toBe(false);
});

test("«Comparar» of the Database offers the own player for the second", async () => {
	const { user, sidebar } = await openMarket();
	await user.click(sidebar.getByRole("button", { name: "Base de datos" }));
	await user.click(
		await screen.findByText("Comparar", { selector: "label *" }),
	);
	const mids = within(await screen.findByRole("group", { name: "Mid" }));
	await user.click(mids.getByRole("button", { name: /Tidewren/ }));
	const [own] = await groupsOf(
		user,
		screen.getByRole("combobox", { name: "Añadir jugador" }),
	);
	expect(own?.name).toBe("Tu club");
	expect(own?.options[0]).toMatch(/^Kilnara/);
});

test("sacked, nobody is the user's", async () => {
	const careers = careersCore();
	const [id = ""] = careers.create({ name: "Forge" });
	careers.edit(id, (state) => {
		state.sacked = { season: 2026, reason: "repeated" };
	});
	const { user, sidebar } = await openCareer(careers);
	await user.click(sidebar.getByRole("button", { name: "Mercado" }));
	await screen.findByRole("table");
	await user.click(rowOf("Tidewren"));
	const groups = await groupsOf(user, compareWith());
	expect(groups.map(({ name }) => name)).not.toContain("Tu club");
});
