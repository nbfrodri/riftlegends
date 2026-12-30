import type { CareerNews, NewsItem } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { careersCore } from "./careers-core";
import { challenge, withDecisions } from "./decision-kit";
import { newsItem, withNews } from "./news-kit";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

// Plan 22, U1 and U2 (#2044), with the real core and made-up news: the big
// story with the rest next to it, the line of the season, the filters and the
// notice of Inicio.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();

const numberOne = newsItem({ importance: 3 });
const transfer = newsItem({
	class: "transfer",
	template: "signing",
	values: { club: "forge", player: "forge-top" },
	closeness: "own",
	link: { to: "player", player: "forge-top" },
	people: [{ kind: "player", id: "forge-top" }],
});
const league = newsItem({
	template: "ranking",
	values: { club: "nightjar", rival: "forge" },
	closeness: "league",
	link: { to: "team", team: "nightjar" },
});
const WEEK = [numberOne, transfer, league];

const texts = {
	"es-ES": {
		news: "Noticias",
		home: "Inicio",
		headline: "Forge, número 1 del mundo",
		signing: "Forge ficha a Emberjaw",
		nightjar: "Nightjar, número 1 del mundo",
		last: "12–18 de enero",
		before: "5–11 de enero",
		preseason: "Pretemporada",
		mine: "Mi club",
		mineNone: "Nada de tu club esta semana",
		myLeague: "Mi liga",
		week: "Semana",
		quiet: "Una semana tranquila",
		rest: "Semana sin partidos",
		returns: "Vuelve el MSI el 25 de junio",
		first: "Tu carrera empieza aquí",
	},
	"en-US": {
		news: "News",
		home: "Home",
		headline: "Forge, world number 1",
		signing: "Forge sign Emberjaw",
		nightjar: "Nightjar, world number 1",
		last: "January 12 – 18",
		before: "January 5 – 11",
		preseason: "Preseason",
		mine: "My club",
		mineNone: "Nothing about your club this week",
		myLeague: "My league",
		week: "Week",
		quiet: "A quiet week",
		rest: "No matches this week",
		returns: "MSI returns on June 25",
		first: "Your career starts here",
	},
} as const;
type Locale = keyof typeof texts;
const es = texts["es-ES"];

const plain = (text: string | null | undefined) =>
	(text ?? "").replace(/[\u00a0\u2009\u202f]/g, " ");

async function open(
	weeks: readonly (readonly NewsItem[])[],
	{
		locale = "es-ES" as Locale,
		notice = null as string | null,
		earlier = false,
		resumes = null as CareerNews["resumes"],
	} = {},
) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	const seasons = [
		...(earlier ? [{ year: 2025, monday: -2, weeks: [WEEK, [transfer]] }] : []),
		{ year: 2026, monday: -3, weeks, resumes },
	];
	withNews(apis, seasons, notice);
	const career = await openCareer({ ...careers, apis: () => apis }, locale);
	const goTo = (name: string) =>
		career.user.click(career.sidebar.getByRole("button", { name }));
	return { ...career, apis, goTo };
}

async function openNews(...from: Parameters<typeof open>) {
	const career = await open(...from);
	const says = texts[from[1]?.locale ?? "es-ES"];
	await career.goTo(says.news);
	await screen.findByRole("heading", { level: 1, name: says.news });
	await screen.findByRole("heading", { level: 2 });
	await screen.findByRole("radiogroup", { name: says.week });
	return career;
}

const lead = () => screen.getByRole("heading", { level: 2 }).textContent;
const others = () =>
	within(screen.getByRole("list", { name: /^(Más noticias|More news)$/ }))
		.getAllByRole("button")
		.map((button) => button.querySelector("b")?.textContent);
const weekRadio = (name: string) =>
	screen
		.getAllByRole<HTMLInputElement>("radio")
		.find((radio) =>
			plain(radio.getAttribute("aria-label")).startsWith(name),
		) as HTMLInputElement;

describe.each(Object.keys(texts) as Locale[])("the news in %s", (locale) => {
	const says = texts[locale];

	test("the first item leads and the rest go next to it", async () => {
		await openNews([[], [], WEEK], { locale });
		expect(lead()).toBe(says.headline);
		expect(others()).toEqual([says.signing, says.nightjar]);
		expect(weekRadio(says.last).checked).toBe(true);
	});

	test("the filters leave the user's club or its league", async () => {
		const { user } = await openNews([[], [numberOne], WEEK], { locale });
		await user.click(screen.getByRole("radio", { name: says.myLeague }));
		expect(lead()).toBe(says.signing);
		expect(others()).toEqual([says.nightjar]);
		await user.click(screen.getByRole("radio", { name: says.mine }));
		expect(lead()).toBe(says.signing);
		expect(screen.queryByRole("list", { name: /^M/ })).toBeNull();
		await user.click(weekRadio(says.before));
		await waitFor(() => expect(lead()).toBe(says.mineNone));
	});

	test("a week without news says so, and the first one what comes", async () => {
		const { user } = await openNews([[], []], { locale });
		expect(lead()).toBe(says.quiet);
		await user.click(weekRadio(says.preseason));
		await waitFor(() => expect(lead()).toBe(says.first));
	});

	test("a week without matches says when they return (#2234)", async () => {
		const resumes = { competition: "msi", day: 175 };
		const { user } = await openNews([[], [], WEEK], { locale, resumes });
		await user.click(weekRadio(says.before));
		await waitFor(() => expect(lead()).toBe(says.rest));
		expect(screen.getByText(says.returns)).toBeTruthy();
	});
});

test("another item takes the lead's place, which it leaves to it", async () => {
	const { user } = await openNews([WEEK]);
	const button = screen.getByRole("button", { name: /Nightjar, número 1/ });
	await user.click(button);
	expect(lead()).toBe(es.nightjar);
	expect(others()).toEqual([es.signing, es.headline]);
	// The focus stays where it was, now on the item that led.
	expect(document.activeElement).toBe(button);
	await user.keyboard("{Enter}");
	expect(lead()).toBe(es.headline);
});

test("a tile has its figure, and a reader what its picture leaves out", async () => {
	await openNews([[], [], [numberOne, transfer, league]]);
	const [signing] = within(
		screen.getByRole("list", { name: "Más noticias" }),
	).getAllByRole("button");
	expect(plain(signing?.textContent)).toMatch(
		/^Libre +Forge ficha a Emberjaw Estaba sin equipo$/,
	);
	// The picture is for the eye alone: the text has its names.
	expect(within(signing as HTMLElement).queryByRole("img")).toBeNull();
});

test("the line of the season is walked with the keyboard", async () => {
	const { user } = await openNews([[transfer], [league], WEEK]);
	weekRadio(es.last).focus();
	await user.keyboard("{ArrowLeft}");
	await waitFor(() => expect(lead()).toBe(es.nightjar));
	expect(document.activeElement).toBe(weekRadio(es.before));
	await user.keyboard("{Home}");
	await waitFor(() => expect(lead()).toBe(es.signing));
	await user.keyboard("{End}");
	await waitFor(() => expect(lead()).toBe(es.headline));
	expect(document.activeElement).toBe(weekRadio(es.last));
	// Only the weeks that are over can be chosen.
	const line = screen.getByRole("radiogroup", { name: "Semana" });
	expect(within(line).getAllByRole("radio")).toHaveLength(3);
});

test("an earlier season opens on its last week", async () => {
	const { user } = await openNews([[], WEEK], { earlier: true });
	await user.click(screen.getByRole("combobox", { name: "Temporada" }));
	await user.click(await screen.findByRole("option", { name: "2025" }));
	await waitFor(() => expect(lead()).toBe(es.signing));
	expect(screen.queryByRole("list", { name: "Más noticias" })).toBeNull();
});

test("a week that cannot be read says so and leaves the line", async () => {
	const { user, apis } = await openNews([[transfer], [league], WEEK]);
	const query = apis.core.query.getMockImplementation();
	apis.core.query.mockImplementation(async (request) =>
		request.kind === "career.news" && "at" in request.params
			? ({ ok: false, error: { code: "internal-error" } } as never)
			: (query?.(request) as never),
	);
	await user.click(weekRadio(es.before));
	await screen.findByRole("alert");
	expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
	await user.click(weekRadio(es.last));
	await waitFor(() => expect(lead()).toBe(es.headline));
	expect(screen.queryByRole("alert")).toBeNull();
});

test("a quiet week has the five from top to support", async () => {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withNews(apis, [{ year: 2026, monday: -3, weeks: [[], []] }]);
	withView(apis, "content.database", (view) => ({
		...view,
		players: [...view.players].reverse(),
	}));
	const { user, sidebar } = await openCareer({ ...careers, apis: () => apis });
	await user.click(sidebar.getByRole("button", { name: es.news }));
	const story = within(await screen.findByTestId("news-lead"));
	expect(
		story.getAllByRole("listitem").map(({ textContent }) => textContent),
	).toEqual(["Emberjaw", "Slagwick", "Kilnara", "Ruvo", "Temperin"]);
});

test("without earlier seasons there is none to choose", async () => {
	await openNews([WEEK]);
	expect(screen.queryByRole("combobox")).toBeNull();
});

test("an item opens what tells more, and coming back keeps its week", async () => {
	const { user, goTo } = await openNews([[transfer], [league], WEEK]);
	await user.click(weekRadio(es.before));
	await waitFor(() => expect(lead()).toBe(es.nightjar));
	screen.getByRole("button", { name: "Ver club" }).focus();
	await user.keyboard("{Enter}");
	await screen.findByRole("heading", { level: 1, name: "Nightjar" });
	await user.click(screen.getByRole("button", { name: "Volver" }));
	await waitFor(() => expect(lead()).toBe(es.nightjar));
	await user.click(weekRadio(es.preseason));
	await waitFor(() => expect(lead()).toBe(es.signing));
	// The whole cover does the same as its button.
	await user.click(screen.getByRole("img", { name: "Retrato de Emberjaw" }));
	const card = await screen.findByRole("dialog", { name: /Emberjaw/ });
	await user.click(within(card).getByRole("button", { name: /^Cerrar/ }));
	await goTo(es.home);
	await goTo(es.news);
	await waitFor(() => expect(lead()).toBe(es.headline));
});

describe("the notice of Inicio (U1)", () => {
	const notice = () =>
		screen.queryByRole("button", { name: new RegExp(es.signing) });

	test("opens the news, and is gone once they are read", async () => {
		const { user, goTo } = await open([WEEK], { notice: transfer.id });
		await waitFor(() => expect(notice()).toBeTruthy());
		await user.click(notice() as HTMLElement);
		await screen.findByRole("heading", { level: 1, name: es.news });
		// On what it told, not on the main item.
		await waitFor(() => expect(lead()).toBe(es.signing));
		await goTo(es.home);
		await screen.findByRole("heading", { level: 1, name: es.home });
		expect(notice()).toBeNull();
	});

	test("is the decision that waits in the news, which leads there (#2090)", async () => {
		careers.create({ name: "Forge" });
		const apis = careers.apis();
		withNews(apis, [{ year: 2026, monday: -3, weeks: [WEEK] }], transfer.id);
		withDecisions(apis, challenge({ asker: "press" }));
		const { user } = await openCareer({ ...careers, apis: () => apis });
		const alert = await screen.findByRole("button", { name: /^El reto/ });
		expect(plain(alert.textContent)).toBe("El reto Hasta el 28 ene");
		// In the place of the week's, never one more.
		expect(notice()).toBeNull();
		await user.click(alert);
		await screen.findByRole("heading", { level: 1, name: es.news });
		await waitFor(() => expect(lead()).toBe("El reto"));
		// Any story can be read, and the decision goes on waiting next to it.
		await user.click(screen.getByRole("button", { name: /Forge ficha/ }));
		expect(lead()).toBe(es.signing);
		await user.click(screen.getByRole("button", { name: "El reto" }));
		expect(lead()).toBe("El reto");
	});

	test("stays while only an older week has been read", async () => {
		const weeks = [[], [league], WEEK];
		const { user, goTo, apis } = await open(weeks, { notice: transfer.id });
		// The season opens with the board's meeting, before any day.
		await goTo("Un día");
		const meeting = within(await screen.findByRole("dialog"));
		await user.click(meeting.getByRole("button", { name: "Cerrar" }));
		await goTo(es.news);
		await waitFor(() => expect(lead()).toBe(es.headline));
		await user.click(weekRadio(es.before));
		await waitFor(() => expect(lead()).toBe(es.nightjar));
		withNews(
			apis,
			[{ year: 2026, monday: -3, weeks: [...weeks, [transfer]] }],
			transfer.id,
		);
		await goTo("Un día");
		await goTo(es.home);
		expect(await screen.findByText(es.signing)).toBeTruthy();
	});

	test("stays read when the career is opened again", async () => {
		const career = await open([WEEK], { notice: transfer.id });
		await career.goTo(es.news);
		await waitFor(() => expect(lead()).toBe(es.headline));
		await career.goTo("Menú principal");
		const menu = await screen.findByRole("region", { name: "Carrera" });
		await career.user.click(
			await within(menu).findByRole("button", { name: "Continuar" }),
		);
		await screen.findByRole("heading", { level: 1, name: es.home });
		expect(notice()).toBeNull();
	});

	test("is told again the week after", async () => {
		const { goTo, apis } = await open([WEEK], { notice: transfer.id });
		await goTo(es.news);
		await waitFor(() => expect(lead()).toBe(es.headline));
		await goTo("Menú principal");
		withNews(
			apis,
			[{ year: 2026, monday: -3, weeks: [WEEK, [transfer]] }],
			transfer.id,
		);
		const menu = await screen.findByRole("region", { name: "Carrera" });
		await within(menu)
			.findByRole("button", { name: "Continuar" })
			.then((button) => button.click());
		await waitFor(() => expect(notice()).toBeTruthy());
	});
});
