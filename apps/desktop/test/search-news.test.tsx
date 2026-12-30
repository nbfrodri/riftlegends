import {
	marketSearches,
	STAFF_ATTRIBUTES,
	staffMember,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { seenMail } from "../src/renderer/careers/seen-marks";
import { careersCore } from "./careers-core";
import { kept, withMail } from "./mail-kit";
import { openCareer } from "./open-career";
import { plain } from "./open-market";
import { withViews } from "./with-views";

// Where a search is told outside the Market (plan 58, E5; #2118): the stop of
// the day it comes back, the mail, the staff and a squad short of someone.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	seenMail.set({});
	setViewportHeight(720);
});

const careers = careersCore();
const text = (element: Element | null) =>
	plain(element?.textContent).replace(/\s+/g, " ").trim();

const person = (name: string, role: "headCoach" | "analyst") =>
	staffMember.parse({
		id: name.toLowerCase(),
		team: "forge",
		name,
		knownRole: { role },
		attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 60])),
		nationality: "ES",
		languages: ["es"],
	});
const staff = [person("Ana", "headCoach"), person("Cy", "analyst")];
const need = {
	role: "mid",
	profile: "winNow",
	transfers: 500_000,
	wages: 200_000,
	maxAge: 99,
	minLevel: 0,
};
const order = { person: "cy", need, day: 0, until: 11 };
const candidate = (player: string) => ({
	player,
	interest: "willing",
	reasons: [{ kind: "upgrade", value: 4 }],
	salary: null,
	signed: false,
	clubClosed: false,
});
const NAMES = ["shoal-mid", "breakwater-mid", "sunspoke-mid"];
const list = {
	...order,
	year: 2026,
	confidence: "sure",
	found: { candidates: NAMES.map(candidate) },
};

/** A career whose core says this of the searches. */
function career(
	searches: object,
	change: Parameters<typeof withViews>[1] = {},
) {
	careers.create({ name: "Forge", staff });
	const apis = careers.apis();
	withViews(apis, {
		"market.searches": () =>
			marketSearches.parse({
				running: [],
				lists: [],
				available: [],
				...searches,
			}),
		...change,
	});
	return apis;
}
type Apis = ReturnType<typeof career>;
const open = (apis: Apis, locale?: string) =>
	openCareer({ ...careers, apis: () => apis }, locale);
type Opened = Awaited<ReturnType<typeof open>>;

async function toTheList({ router }: Opened) {
	await waitFor(() =>
		expect(router.state.location.pathname).toBe("/carrera/mercado"),
	);
	await screen.findByRole("region", { name: "Lista de Mid, de Cy" });
}

test("the day it comes back, the stop shows whom and leads to the list", async () => {
	const opened = await open(
		career(
			{ lists: [list] },
			{
				"season.overview": (view) => ({
					...view,
					stops: [{ kind: "search", id: "2026/11/cy" }],
				}),
			},
		),
	);
	const { next, user } = opened;
	await next();
	const board = await screen.findByRole("dialog");
	await user.click(within(board).getAllByRole("button").at(-1) as HTMLElement);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	await next();
	const stop = await screen.findByRole("dialog", {
		name: /^Ya tienes la lista/,
	});
	await user.click(
		await within(stop).findByRole("button", {
			name: /Cy trae 3 nombres para Mid/,
		}),
	);
	await toTheList(opened);
	expect(screen.queryByRole("dialog")).toBeNull();
});

describe("the mail", () => {
	const search = (outcome: string, players: string[] = []) =>
		kept("search", 90, {
			staff: "cy",
			role: "mid",
			until: 11,
			outcome,
			players,
		});
	async function openMail(message: object, locale?: "en-US") {
		const apis = career({ lists: [list] });
		withMail(apis, { kept: [message] });
		const opened = await open(apis, locale);
		const mail = locale ? /^Mail/ : /^Correo/;
		await opened.user.click(
			await opened.sidebar.findByRole("button", { name: mail }),
		);
		return { ...opened, letter: await screen.findByRole("article") };
	}

	test("names whom it has found and opens the list", async () => {
		const opened = await openMail(search("found", NAMES));
		const { letter, user } = opened;
		expect(text(letter)).toMatch(/Cy trae 3 nombres para Mid/);
		await user.click(
			within(letter).getByRole("button", { name: "Ver la lista" }),
		);
		await toTheList(opened);
	});

	test.each([
		["nobody", /Cy no encuentra a nadie para Mid/, 1],
		["left", /Te quedas sin la lista de Mid.*Cy se fue a otro club/, 0],
		["seasonEnded", /sin la lista de Mid.*La temporada acabó antes/, 0],
	])("says how it ended: %s", async (outcome, said, buttons) => {
		const { letter } = await openMail(search(outcome));
		expect(text(letter)).toMatch(said);
		expect(within(letter).queryAllByRole("button")).toHaveLength(buttons);
	});

	test("in English too", async () => {
		const { letter } = await openMail(search("found", NAMES), "en-US");
		expect(text(letter)).toMatch(/Cy brings 3 names for Mid/);
	});
});

test("the staff screen says who is out and until when", async () => {
	const { sidebar, user } = await open(career({ running: [order] }));
	await user.click(await sidebar.findByRole("button", { name: /^Staff/ }));
	expect(
		await within(screen.getByRole("main")).findByText(/^Vuelve el \d+ \w+/),
	).toBeTruthy();
});

test("a squad with nobody in a position offers to have one looked for", async () => {
	const apis = career(
		{
			available: [
				{ person: "cy", days: 11, until: 11, inTime: true, confidence: "sure" },
			],
		},
		{
			"team.profile": (view) => ({
				...view,
				players: view.players.filter(({ role }) => role !== "mid"),
			}),
		},
	);
	const { sidebar, user } = await open(apis);
	await user.click(await sidebar.findByRole("button", { name: /^Plantilla/ }));
	expect(await screen.findByText("Sin Mid")).toBeTruthy();
	await user.click(
		screen.getByRole("button", { name: "Encargar una búsqueda de Mid" }),
	);
	const dialog = await screen.findByRole("alertdialog", {
		name: "¿A quién buscas?",
	});
	expect(
		within(dialog).getByRole("radio", { name: "Mid", checked: true }),
	).toBeTruthy();
});
