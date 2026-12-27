import { STAFF_ATTRIBUTES, staffMember } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { withHistory } from "./history-answers";
import { openCareer } from "./open-career";

// Plan 27, U2 (#1723, #1724): in the history, the name or the photo of someone
// opens their card, and the crest of a club its page.

afterEach(cleanup);
beforeEach(() => localStorage.clear());
const careers = careersCore();

const coach = staffMember.parse({
	id: "coach",
	team: "forge",
	name: "The Coach",
	knownRole: { role: "headCoach" },
	attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 60])),
	nationality: "ES",
	languages: ["es"],
});

async function openHistory(view?: string, staff = [coach]) {
	careers.create({ name: "Forge 2026", staff });
	const career = await openCareer(careers);
	withHistory(career);
	await career.user.click(
		career.sidebar.getByRole("button", { name: "Historial" }),
	);
	if (view)
		await career.user.click(await screen.findByRole("radio", { name: view }));
	return career;
}

async function openForge() {
	const career = await openHistory();
	await career.router.navigate({
		to: "/carrera/equipo/$team",
		params: { team: "forge" },
	});
	return career;
}

const PLAYER = "Ficha de jugador: Emberjaw";
const COACH = "Ficha de staff: The Coach";
const card = (name: string) => screen.findByRole("dialog", { name });
type User = Awaited<ReturnType<typeof openHistory>>["user"];

/** Opens `name` from `button`, which has the focus again once it is closed. */
async function opensCard(user: User, button: HTMLElement, name: string) {
	await user.click(button);
	await card(name);
	await user.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(document.activeElement).toBe(button);
}

test("the cover: a champion by name or photo, the coach and the clubs", async () => {
	const { user, router } = await openHistory();
	const list = within(await screen.findByRole("list", { name: "Campeones" }));
	const name = await list.findByRole("button", { name: /Best top$/ });
	await opensCard(user, name, PLAYER);
	// The photo is for the mouse: the focus goes to the name.
	const [photo] = document.querySelectorAll('[data-slot="mate"]');
	await user.click(photo as HTMLElement);
	await card(PLAYER);
	await user.keyboard("{Escape}");
	expect(document.activeElement).toBe(name);
	// With the keyboard too.
	await user.keyboard("{Enter}");
	await card(PLAYER);
	await user.keyboard("{Escape}");
	await opensCard(
		user,
		screen.getByRole("button", { name: /^The Coach ?Head coach$/ }),
		COACH,
	);
	await user.click(screen.getByRole("button", { name: "Subcampeón: Shoal" }));
	expect(router.state.location.pathname).toBe("/carrera/equipo/shoal");
});

test("the champion opens from the headline, and from the final standings", async () => {
	const { user, router } = await openHistory();
	const headline = within(await screen.findByRole("heading", { level: 2 }));
	await user.click(await headline.findByRole("button", { name: "Forge" }));
	expect(router.state.location.pathname).toBe("/carrera/equipo/forge");
	router.history.back();
	const places = within(
		await screen.findByRole("list", { name: "Clasificación final" }),
	);
	await user.click(await places.findByRole("button", { name: "Shoal" }));
	expect(router.state.location.pathname).toBe("/carrera/equipo/shoal");
});

test("who is no longer in the career opens nothing", async () => {
	const { user } = await openHistory();
	const list = within(await screen.findByRole("list", { name: "Campeones" }));
	await list.findByRole("button", { name: /Best top$/ });
	expect(list.getAllByRole("button")).toHaveLength(1);
	expect(document.querySelectorAll('button[data-slot="mate"]')).toHaveLength(1);
	await user.click(
		screen.getByRole("radio", { name: "2025, SK Telecom T1 gana Worlds" }),
	);
	const headline = await screen.findByRole("heading", { level: 2 });
	await waitFor(() => expect(headline.textContent).toMatch(/^SK Telecom T1/));
	expect(within(headline).queryByRole("button")).toBeNull();
	expect(
		screen.getByRole("img", { name: "Subcampeón: KT Rolster" }),
	).toBeTruthy();
});

test("a champion who is now on the staff opens the card of the staff", async () => {
	const retired = staffMember.parse({
		...coach,
		id: "best-jungle",
		name: "Best jungle",
	});
	const { user } = await openHistory(undefined, [retired]);
	const list = within(await screen.findByRole("list", { name: "Campeones" }));
	await opensCard(
		user,
		await list.findByRole("button", { name: /Best jungle$/ }),
		"Ficha de staff: Best jungle",
	);
});

test("the ideal teams: the player, by name or photo, and the club", async () => {
	const { user, router } = await openHistory("Equipos ideales");
	const [top] = within(
		await screen.findByRole("list", { name: "Primer equipo ideal" }),
	).getAllByRole("listitem");
	const first = within(top as HTMLElement);
	const name = await first.findByRole("button", { name: /Best top$/ });
	await opensCard(user, name, PLAYER);
	await user.click(top?.querySelector('[data-slot="photo"]') as HTMLElement);
	await card(PLAYER);
	await user.keyboard("{Escape}");
	expect(document.activeElement).toBe(name);
	await user.click(first.getByRole("button", { name: "Forge" }));
	expect(router.state.location.pathname).toBe("/carrera/equipo/forge");
});

test("a club's year: its players, its coach and who beat it", async () => {
	const { user, router } = await openForge();
	await user.click(await screen.findByRole("radio", { name: "Historial" }));
	const team = within(
		await screen.findByRole("list", { name: "Equipo de 2026" }),
	);
	const player = await team.findByRole("button", { name: /Best top$/ });
	await opensCard(user, player, PLAYER);
	expect(team.getAllByRole("button")).toHaveLength(1);
	await opensCard(
		user,
		screen.getByRole("button", { name: "The Coach" }),
		COACH,
	);
	await user.click(screen.getByRole("button", { name: /^The Coach, / }));
	await card(COACH);
	await user.keyboard("{Escape}");
	await user.click(screen.getByRole("button", { name: "Shoal" }));
	expect(router.state.location.pathname).toBe("/carrera/equipo/shoal");
});

test("from the life of a player, the card of whoever is chosen takes its place", async () => {
	const { user } = await openForge();
	const [, , row] = await within(
		await screen.findByRole("table", { name: "Plantilla" }),
	).findAllByRole("row");
	const trigger = row as HTMLElement;
	trigger.focus();
	await user.keyboard("{Enter}");
	const open = async () => {
		const life = within(await screen.findByRole("dialog"));
		await user.click(await life.findByRole("radio", { name: "Carrera" }));
		return within(await life.findByRole("list", { name: "Equipo de 2026" }));
	};
	await user.click(
		await (await open()).findByRole("button", { name: /Best top$/ }),
	);
	await card(PLAYER);
	expect(screen.getAllByRole("dialog")).toHaveLength(1);
	// Closed on another player, the focus goes back to who opened the first.
	await user.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(document.activeElement).toBe(trigger);
	await user.keyboard("{Enter}");
	await user.click(
		await (await open()).findByRole("button", { name: "The Coach" }),
	);
	await card(COACH);
	expect(screen.getAllByRole("dialog")).toHaveLength(1);
	await user.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(document.activeElement).toBe(trigger);
});

test("a club of the life of a player opens its page and closes the card", async () => {
	const { user, router } = await openForge();
	const [, player] = await within(
		await screen.findByRole("table", { name: "Plantilla" }),
	).findAllByRole("row");
	player?.focus();
	await user.keyboard("{Enter}");
	const life = within(await screen.findByRole("dialog"));
	await user.click(await life.findByRole("radio", { name: "Carrera" }));
	await life.findByRole("list", { name: "Equipo de 2026" });
	const [club] = await life.findAllByRole("button", { name: "Forge" });
	await user.click(club as HTMLElement);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(router.state.location.pathname).toBe("/carrera/equipo/forge");
});
