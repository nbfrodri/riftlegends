import type { CareerOverview, QueryKind } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { newsItem, withNews } from "./news-kit";
import { openCareer } from "./open-career";
import { hold, withView } from "./with-view";

// Plan 14, I2 and I3 (#1996), with the real core and views changed where a
// state is hard to reach: the match leads, then what waits for an answer, the
// board, the table and the world ranking.

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
});

const careers = careersCore();
type Core = Pick<ReturnType<typeof careers.apis>, "core">;

/** Forge's career on Inicio, its core changed before it opens. */
async function open(change: (apis: Core) => void = () => {}, locale = "es-ES") {
	const apis = careers.apis();
	change(apis);
	return openCareer({ ...careers, apis: () => apis }, locale);
}

const overview =
	(change: (home: CareerOverview) => Partial<CareerOverview>) => (apis: Core) =>
		withView(apis, "career.overview", (home) =>
			home ? { ...home, ...change(home) } : home,
		);

/** Days until the next series, whatever the calendar says. */
const inDays = (days: number) =>
	overview(({ day, next }) => ({
		next: next && { ...next, day: (day ?? 0) + days },
	}));

const region = (name: string | RegExp) => screen.findByRole("region", { name });

test("Inicio skips the fans notice after preseason", async () => {
	careers.create({ name: "Forge" });
	const { core } = await open(overview(() => ({ preseason: false, day: 50 })));
	await region("Próxima serie");
	expect(
		core.query.mock.calls.filter(([q]) => q.kind === "career.clubFans"),
	).toHaveLength(0);
});

test("Inicio never reads full standings or the opponent's history", async () => {
	careers.create({ name: "Forge" });
	const { core } = await open();
	await region("Próxima serie");
	const kinds = core.query.mock.calls.map(([q]) => q.kind);
	expect(
		["career.ranking", "career.teamRanking"].map(
			(kind) => kinds.filter((asked) => asked === kind).length,
		),
	).toEqual([0, 0]);
});

const asked = (players: string[], day: number) => ({
	kind: "requests",
	id: `requests-renew-${day}`,
	asks: "renew",
	players,
	day,
});
const bench = (club: string, day: number) => ({
	kind: "bench",
	id: `bench-${club}`,
	offerId: `bench-${club}`,
	club,
	day,
});
/** What the core says that waits for an answer. */
const mail = (apis: Core, ...messages: object[]) =>
	withView(apis, "career.waitingMail", () => messages as never);
const played = (
	opponent: string,
	day: number,
	score: [number, number] = [2, 0],
) => ({
	series: `s-${day}`,
	competition: "rift-league",
	stage: "regular",
	day,
	opponent,
	score,
	won: score[0] > score[1],
});
const news = (team: string) => ({
	team,
	former: false,
	sacked: { id: `${team}-old`, nick: "Kestrel" },
	hired: { id: `${team}-new`, nick: "Orbit" },
});

test("reads and takes the focus in the order it matters: match, alerts, board, table, ranking", async () => {
	careers.create({ name: "Forge" });
	await open((apis) => mail(apis, asked(["Emberjaw"], 27)));
	const home = screen.getByRole("heading", { level: 1 })
		.parentElement as HTMLElement;
	await region("Ranking mundial");
	const alerts = await screen.findByRole("list", { name: "Avisos" });
	const blocks = [
		await region("Próxima serie"),
		alerts,
		await region("La directiva"),
		await region(/^Clasificación/),
		await region("Ranking mundial"),
	];
	for (const [index, block] of blocks.slice(1).entries())
		expect(
			(blocks[index] as HTMLElement).compareDocumentPosition(block) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();

	// Tab follows the page, as long as nothing asks for another place.
	const stops = [
		...home.querySelectorAll<HTMLElement>(
			"button, a[href], input, [tabindex]:not([tabindex='-1'])",
		),
	];
	expect(stops.filter(({ tabIndex }) => tabIndex > 0)).toEqual([]);
	const visited = stops
		.map((stop) => blocks.findIndex((block) => block.contains(stop)))
		.filter((at, index, all) => at !== all[index - 1]);
	expect(visited).toEqual([0, 1, 2, 3, 4]);
});

describe("the next series", () => {
	test.each([
		["es-ES", "Próxima serie", 0, "Hoy"],
		["es-ES", "Próxima serie", 1, "Mañana"],
		["en-US", "Next series", 0, "Today"],
		["en-US", "Next series", 1, "Tomorrow"],
	])("in %s, %s in %i days says %s", async (locale, name, days, text) => {
		careers.create({ name: "Forge" });
		await open(inDays(days), locale);
		expect(within(await region(name)).getByText(text)).toBeTruthy();
	});

	test.each([
		["es-ES", "Próxima serie", "13 ene", "Dentro de 12 días"],
		["en-US", "Next series", "Jan 13", "In 12 days"],
	])(
		"in %s, a later one leads with its date",
		async (locale, name, date, left) => {
			careers.create({ name: "Forge" });
			await open(
				overview(({ next }) => ({
					day: 0,
					next: next && { ...next, day: 12 },
				})),
				locale,
			);
			const series = within(await region(name));
			expect(series.getByText(date)).toBeTruthy();
			expect(series.getByText(left)).toBeTruthy();
		},
	);

	test("shows the five of each side, from Top to Support", async () => {
		careers.create({ name: "Forge" });
		await open();
		const series = within(await region("Próxima serie"));
		const lineups = await series.findAllByRole("list", { name: /^Titulares/ });
		expect(lineups).toHaveLength(2);
		for (const lineup of lineups)
			expect(within(lineup).getAllByRole("listitem")).toHaveLength(5);
		// The fictional players have no photo: a silhouette takes its place.
		expect(series.getAllByRole("img", { name: /^Retrato de / })).toHaveLength(
			10,
		);
	});

	test("without a rival yet it says so and offers nobody to open", async () => {
		careers.create({ name: "Forge" });
		await open(
			overview(({ next }) => ({ next: next && { ...next, opponent: null } })),
		);
		const series = within(await region("Próxima serie"));
		expect(series.getByText("Rival por decidir")).toBeTruthy();
		expect(series.queryByRole("button")).toBeNull();
		expect(
			await series.findAllByRole("list", { name: /^Titulares/ }),
		).toHaveLength(1);
	});

	test("with none left it says so and keeps the latest series", async () => {
		careers.create({ name: "Forge" });
		await open(
			overview(() => ({
				day: 300,
				next: null,
				recent: [9, 8, 7, 2, 1].map((day) => played("shoal", day)),
			})),
		);
		const series = within(await region("Próxima serie"));
		expect(
			series.getByText("No te quedan series esta temporada."),
		).toBeTruthy();
		expect(
			within(await region("Últimas series")).getAllByRole("button"),
		).toHaveLength(5);
	});

	test.each([
		["es-ES", /^3\.º en la liga$/, /^7\.º del mundo$/, "Últimas series de"],
		["en-US", /^#3 in the league$/, /^#7 in the world$/, "Latest series of"],
	])(
		"in %s, says where both stand and what they come from",
		async (locale, league, world, latest) => {
			careers.create({ name: "Forge" });
			let rival = "";
			await open((apis) => {
				overview((home) => {
					rival = home.next?.opponent ?? "";
					return { recent: [played("shoal", 9), played("shoal", 2)] };
				})(apis);
				withView(apis, "team.profile", (profile) => ({
					...profile,
					recent: [
						played("breakwater", 9, [1, 2]),
						played("breakwater", 2, [1, 2]),
					],
				}));
				withView(
					apis,
					"competition.standings",
					(table) =>
						table && {
							...table,
							rows: table.rows.map((row, at) => ({
								...row,
								rank: row.team === rival ? 3 : at + 10,
								seriesWins: 1,
							})),
						},
				);
				withView(
					apis,
					"career.homeRanking",
					(ranking) =>
						ranking && {
							...ranking,
							rival: 7,
						},
				);
			}, locale);
			const series = within(
				await region(locale === "es-ES" ? "Próxima serie" : "Next series"),
			);
			const reads = (text: RegExp) =>
				series.getByText((_, node) => text.test(node?.textContent ?? ""), {
					selector: "li",
				});
			expect(reads(league)).toBeTruthy();
			expect(reads(world)).toBeTruthy();
			// Both read the same way: the latest first, next to its label.
			const both = series.getAllByRole("region", {
				name: new RegExp(latest.replace(/ (de|of)$/, "")),
			});
			expect(both).toHaveLength(2);
			expect(both[1]?.getAttribute("aria-label")).toContain(latest);
			expect(
				both.map((block) =>
					within(block)
						.getAllByRole("button")
						.map(({ textContent }) => textContent?.replace(/\s/g, "")),
				),
			).toEqual([
				["2–0", "2–0"],
				["B1–2", "B1–2"],
			]);
			for (const [at, block] of both.entries()) {
				const opponent = at ? "Breakwater" : "Shoal";
				for (const entry of within(block).getAllByRole("button"))
					expect(entry.getAttribute("aria-label")).toContain(opponent);
				const [first, second] = within(block).getAllByRole("button");
				expect(first?.getAttribute("aria-label")).toMatch(/10 ene|Jan 10/);
				expect(second?.getAttribute("aria-label")).toMatch(/3 ene|Jan 3/);
			}
		},
	);
});

test("before any series is played, only the world has places", async () => {
	careers.create({ name: "Forge" });
	await open();
	const series = await region("Próxima serie");
	await waitFor(() =>
		expect(series.textContent?.match(/del mundo/g)).toHaveLength(2),
	);
	expect(series.textContent).not.toContain("en la liga");
});

test("the line-ups leave the substitutes out", async () => {
	careers.create({ name: "Forge" });
	await open((apis) =>
		withView(apis, "team.profile", (profile) => ({
			...profile,
			players: profile.players.flatMap((player) => [
				{ ...player, id: `${player.id}-sub`, handle: "Reserva", sub: true },
				player,
			]),
		})),
	);
	const series = within(await region("Próxima serie"));
	for (const lineup of await series.findAllByRole("list", {
		name: /^Titulares/,
	}))
		expect(within(lineup).getAllByRole("listitem")).toHaveLength(5);
	expect(series.queryByText("Reserva")).toBeNull();
});

test("asks the ranking only for the leaders and its own club", async () => {
	careers.create({ name: "Forge" });
	const { core } = await open();
	await region("Ranking mundial");
	const asked = core.query.mock.calls
		.map(([request]) => request)
		.filter(({ kind }) => kind === "career.homeRanking")
		.map(({ params }) => params);
	expect(asked).toEqual([{ limit: 5, rival: expect.any(String) }]);
});

test.each<QueryKind>([
	"career.homeRanking",
	"career.offers",
	"career.waitingMail",
	"career.managerNews",
	"career.news",
	"career.finances",
	"competition.standings",
	"team.profile",
])("the loading screen stays until %s is read", async (kind) => {
	careers.create({ name: "Forge" });
	let release = () => {};
	let others = 0;
	await open(({ core }) => {
		release = hold(core, kind);
		const query = core.query.getMockImplementation();
		core.query.mockImplementation(async (request) => {
			if (request.kind === kind) return query?.(request) as never;
			others++;
			const result = await query?.(request);
			others--;
			return result as never;
		});
	});
	const loading = { name: "Cargando la carrera" };
	await screen.findByRole("status", loading);
	// Everything else has answered and is on the page.
	await region("Objetivos");
	await waitFor(() => expect(others).toBe(0));
	expect(screen.getByRole("status", loading)).toBeTruthy();
	release();
	await waitFor(() => expect(screen.queryByRole("status", loading)).toBeNull());
});

describe("the alerts", () => {
	test("there is no list without any", async () => {
		careers.create({ name: "Forge" });
		await open();
		await region("Ranking mundial");
		expect(screen.queryByRole("list", { name: "Avisos" })).toBeNull();
		expect(screen.queryByRole("status")).toBeNull();
	});

	const four = (apis: Core) => {
		withView(apis, "career.managerNews", () => [news("shoal")] as never);
		withView(apis, "career.copyStatus", () => ({
			copying: false,
			failed: "disk-full",
		}));
		mail(apis, asked(["Emberjaw"], 27), bench("breakwater", 30));
	};

	test("the item of the news goes before the managers", async () => {
		careers.create({ name: "Forge" });
		const item = newsItem({ closeness: "own" });
		const { user } = await open((apis: Core) => {
			four(apis);
			withNews(apis, [{ year: 2026, monday: -3, weeks: [[item]] }], item.id);
		});
		await screen.findByRole("button", { name: "2 avisos más" });
		const list = screen.getByRole("list", { name: "Avisos" });
		const texts = within(list)
			.getAllByRole("listitem")
			.map(({ textContent }) => textContent ?? "");
		expect(texts[0]).toMatch(/^No se pudo hacer la copia/);
		await user.click(screen.getByRole("button", { name: "2 avisos más" }));
		const all = within(screen.getByRole("dialog", { name: "Avisos" }))
			.getAllByRole("listitem")
			.map(({ textContent }) => textContent ?? "");
		expect(all[3]).toMatch(/^Forge, número 1 del mundo/);
		expect(all[4]).toMatch(/^Orbit es el nuevo manager/);
	});

	test("four fit: first the warning, then what waits for an answer, then the news", async () => {
		careers.create({ name: "Forge" });
		const { user, router } = await open(four);
		const list = await screen.findByRole("list", { name: "Avisos" });
		await waitFor(() =>
			expect(within(list).getAllByRole("listitem")).toHaveLength(4),
		);
		const texts = within(list)
			.getAllByRole("listitem")
			.map(({ textContent }) => textContent ?? "");
		expect(texts[0]).toMatch(/^No se pudo hacer la copia/);
		expect(texts[1]).toMatch(/^Emberjaw quiere renovar.*Hasta el 28 ene/);
		expect(texts[2]).toMatch(/^\w+ quiere ficharte.*Hasta el 31 ene/);
		expect(texts[3]).toMatch(/^Orbit es el nuevo manager.*Sustituye a Kestrel/);
		await user.click(
			within(list).getByRole("button", { name: /^Orbit es el nuevo manager/ }),
		);
		expect(router.state.location.pathname).toBe("/carrera/equipo/shoal");
	});

	test.each([
		[
			"es-ES",
			"Avisos",
			"Contrato",
			/^Kilnara ya es residente No ocupa plaza de importado$/,
		],
		[
			"en-US",
			"Alerts",
			"Contract",
			/^Kilnara is now a resident Takes no import slot$/,
		],
	])(
		"in %s, a player who became a resident, before the news of the managers",
		async (locale, title, contract, text) => {
			careers.create({ name: "Forge" });
			const { user } = await open((apis) => {
				four(apis);
				mail(apis, asked(["Emberjaw"], 27));
				overview(() => ({
					residents: [{ player: "forge-mid", handle: "Kilnara" }] as never,
				}))(apis);
			}, locale);
			const list = await screen.findByRole("list", { name: title });
			await waitFor(() =>
				expect(within(list).getAllByRole("listitem")).toHaveLength(4),
			);
			expect(within(list).getAllByRole("listitem")[2]?.textContent).toMatch(
				text,
			);
			await user.click(within(list).getByRole("button", { name: text }));
			const dialog = within(await screen.findByRole("dialog"));
			expect(
				dialog.getByRole<HTMLInputElement>("radio", { name: contract }).checked,
			).toBe(true);
		},
	);

	test("the failed copy is seen with four messages waiting (N3)", async () => {
		careers.create({ name: "Forge" });
		await open((apis) => {
			four(apis);
			mail(apis, ...["a", "b", "c", "d"].map((club, at) => bench(club, at)));
		});
		const list = await screen.findByRole("list", { name: "Avisos" });
		await within(list).findByRole("button", { name: "3 avisos más" });
		const texts = within(list)
			.getAllByRole("listitem")
			.map(({ textContent }) => textContent ?? "");
		expect(texts[0]).toMatch(/^No se pudo hacer la copia/);
		expect(texts[1]).toMatch(/a quiere ficharte/);
		expect(texts[2]).toMatch(/b quiere ficharte/);
	});

	test("with more, the fourth place says how many are left and opens them all", async () => {
		careers.create({ name: "Forge" });
		const { user } = await open((apis) => {
			four(apis);
			mail(
				apis,
				...["forge-top", "forge-mid", "forge-bot"].map((name, at) =>
					asked([name], 27 + at),
				),
				bench("breakwater", 30),
			);
		});
		const list = await screen.findByRole("list", { name: "Avisos" });
		const more = await within(list).findByRole("button", {
			name: "3 avisos más",
		});
		expect(within(list).getAllByRole("listitem")).toHaveLength(4);
		await user.click(more);
		const all = within(await screen.findByRole("dialog", { name: "Avisos" }));
		expect(all.getAllByRole("listitem")).toHaveLength(6);
		await user.click(all.getByRole("button", { name: "Cerrar" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		await user.click(more);
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: /^Ruvo quiere renovar/,
			}),
		);
		const view = await screen.findByRole("radio", { name: "Contrato" });
		expect((view as HTMLInputElement).checked).toBe(true);
	});
});

test("without the trust the board still shows the money and the objectives", async () => {
	careers.create({ name: "Forge" });
	await open((apis) =>
		withView(apis, "career.overview", (home) => {
			if (!home) return home;
			const { board: _, ...rest } = home;
			return rest;
		}),
	);
	const board = within(await region("La directiva"));
	expect(board.queryByRole("meter")).toBeNull();
	expect(board.getByRole("region", { name: "Finanzas" })).toBeTruthy();
	expect(
		within(board.getByRole("region", { name: "Objetivos" })).getAllByRole(
			"listitem",
		).length,
	).toBeGreaterThan(0);
});

test("the season over shows how each objective ended", async () => {
	careers.create({ name: "Forge" });
	await open(
		overview(({ objectives: [first] }) => ({
			day: null,
			next: null,
			objectives: first
				? [
						{ ...first, status: "met", placement: 2 } as typeof first,
						{
							id: "qualify",
							kind: "qualify",
							to: ["worlds"],
							qualified: null,
							status: "missed",
						} as unknown as typeof first,
					]
				: [],
		})),
	);
	const over = within(await region("Resumen"));
	expect(
		over.getByRole("heading", { name: "Temporada 2026 terminada" }),
	).toBeTruthy();
	const [first, missed, ...rest] = within(
		over.getByRole("list", { name: "Resultados" }),
	).getAllByRole("listitem");
	expect(first?.textContent).toContain("2.º");
	const colour = (item?: HTMLElement) =>
		item?.querySelector("b")?.className.match(/text-(?:good|bad)/)?.[0];
	expect(colour(first)).toBe("text-good");
	expect(rest).toEqual([]);
	expect(missed?.textContent).toContain("Fuera");
	expect(colour(missed)).toBe("text-bad");
});

test("an objective already under way on arrival says it does not lower the trust", async () => {
	careers.create({ name: "Forge" });
	await open(
		overview(({ objectives: [first, ...rest] }) => ({
			objectives: first ? [{ ...first, inherited: true }, ...rest] : [],
		})),
	);
	const objectives = within(await region("Objetivos"));
	expect(
		objectives.getAllByText(
			"Ya empezado a tu llegada: fallarlo no baja la confianza.",
		),
	).toHaveLength(1);
	expect(objectives.getAllByText("Fallarlo no resta")).toHaveLength(1);
});

/** The core fails to answer `kind`. */
const failing =
	(kind: QueryKind) =>
	({ core }: Core) => {
		const query = core.query.getMockImplementation();
		core.query.mockImplementation(async (request) =>
			request.kind === kind
				? ({
						ok: false,
						error: { code: "internal-error", params: {} },
					} as never)
				: (query?.(request) as never),
		);
	};

test("without what waits for an answer, the home is the error", async () => {
	careers.create({ name: "Forge" });
	await open(failing("career.waitingMail"));
	expect(await screen.findByRole("alert")).toBeTruthy();
	expect(screen.queryByRole("region", { name: "Próxima serie" })).toBeNull();
});

test.each<QueryKind>([
	"career.homeRanking",
	"career.finances",
	"competition.standings",
	"team.profile",
])("without %s the rest of the home stands, and it says so", async (kind) => {
	careers.create({ name: "Forge" });
	await open(failing(kind));
	expect((await screen.findAllByRole("alert")).length).toBeGreaterThan(0);
	for (const name of ["Próxima serie", "La directiva", "Objetivos"])
		expect(await region(name)).toBeTruthy();
});
