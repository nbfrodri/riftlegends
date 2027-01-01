import type { ElectronApplication, Page } from "@playwright/test";
import {
	DRAKES,
	type MatchView,
	type SeriesOptions,
} from "@rift-legends/contracts";
import en from "../../../packages/i18n/locales/en.json" with { type: "json" };
import es from "../../../packages/i18n/locales/es.json" with { type: "json" };
import type { CoreBridge } from "../src/main/core-bridge";
import { expect, test } from "./fixtures";
import { playQuickDraftBo5 } from "./quick-draft-flow";

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

declare const riftCore: CoreBridge;

const sizes = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
	{ width: 1920, height: 1080 },
];
const championNames = [
	"Aurelion Sol",
	"Heimerdinger",
	"Kog'Maw",
	"Tahm Kench",
	"Nunu & Willump",
];
/** #536: the two longest team names in the real content, on the fictional teams. */
const longTeamNames: Readonly<Record<string, string>> = {
	Forge: "Fukuoka SoftBank HAWKS gaming",
	Shoal: "Hanwha Life Esports",
};

/** Rename the displayed options while the real core plays the same fictional series. */
async function useLongNames(
	app: ElectronApplication,
	teamNames: Readonly<Record<string, string>> = {},
) {
	await app.evaluate(
		(_, { names, teamNames }) => {
			const { query } = riftCore;
			riftCore.query = async (body) => {
				const result = await query(body);
				if (
					!result.ok ||
					!("view" in result) ||
					JSON.parse(body).kind !== "series.options"
				)
					return result;
				const options = result.view as SeriesOptions;
				return {
					...result,
					view: {
						...options,
						champions: options.champions.map((champion, i) => ({
							...champion,
							name: names[i % names.length],
						})),
						teams: options.teams.map((team) => ({
							...team,
							name: teamNames[team.name] ?? team.name,
							players: team.players.map((player, i) => ({
								...player,
								handle: `Thundershield${i + 1}`,
							})),
						})),
					},
				};
			};
		},
		{ names: championNames, teamNames },
	);
}

/**
 * #913: every map ends with the widest dragons' row, in both columns: four
 * dragons and the mountain soul. Only what the screen reads changes.
 */
async function useWidestDragons(app: ElectronApplication) {
	await app.evaluate(() => {
		const { query } = riftCore;
		riftCore.query = async (body) => {
			const result = await query(body);
			if (
				!result.ok ||
				!("view" in result) ||
				JSON.parse(body).kind !== "match.view"
			)
				return result;
			const match = result.view as MatchView;
			const widest = {
				dragons: 4,
				drakes: ["ocean", "cloud", "mountain", "mountain"],
				soul: true,
				soulType: "mountain",
			} as const;
			return {
				...result,
				view: {
					...match,
					snapshots: match.snapshots.map((map, i, all) =>
						i < all.length - 1
							? map
							: {
									...map,
									blue: { ...map.blue, ...widest },
									red: { ...map.red, ...widest },
								},
					),
				},
			};
		};
	});
}

/**
 * #2258: every map is told with the longest reasons: the rival pair with poor
 * chemistry, two long causes and a draft that cost the user an edge. Only what
 * the screen reads changes.
 */
async function useLongestReasons(app: ElectronApplication) {
	await app.evaluate(() => {
		const { query } = riftCore;
		const chance = (low: number) => ({
			kind: "range",
			analyst: "ana",
			provisional: false,
			low,
			high: low + 15,
		});
		const longest = ["chemistry", "earlyFade", "openLanes"] as const;
		riftCore.query = async (body) => {
			const { kind, params } = JSON.parse(body);
			if (kind === "odds.view" && params.screen === "result")
				return {
					ok: true,
					view: { before: chance(45), after: chance(35), moved: "down" },
				};
			const result = await query(body);
			if (!result.ok || !("view" in result) || kind !== "match.view")
				return result;
			const match = result.view as MatchView;
			const started = match.facts.find((f) => f.type === "match.started");
			const ended = match.facts.find((f) => f.type === "match.ended");
			if (!started || !ended) return result;
			const favored = ended.winner === started.blue ? "blue" : "red";
			const [first, second] = ended.players.filter(
				({ team }) => team !== ended.winner,
			);
			const events = match.facts.filter((f) => f.type === "match.event");
			const reason = new Map(
				ended.decisive.map(({ event }, i) => [events[event], longest[i]]),
			);
			return {
				...result,
				view: {
					...match,
					facts: match.facts.map((fact) => {
						const key = fact.type === "match.event" && reason.get(fact);
						return key ? { ...fact, causes: [{ key, points: 90 }] } : fact;
					}),
					chemistry: {
						favored,
						side: favored === "blue" ? "red" : "blue",
						pair: [first?.player, second?.player],
					},
				},
			};
		};
	});
}

/** #1784, #2258: why the map ended so is whole, on screen, with its lines. */
async function expectReasonsWhole(page: Page) {
	const why = page.getByRole("region", { name: /^Por qué / });
	await expect(why).toBeInViewport({ ratio: 1 });
	await expect(why.getByText("Tu draft te costó ventaja")).toBeInViewport({
		ratio: 1,
	});
	await expect(why.getByText(/^Poca química /)).toBeVisible();
	const plays = await why.getByRole("listitem").count();
	expect(plays).toBeGreaterThan(0);
	await expect(why.locator("[data-mark]")).toHaveCount(plays);
	const problems = await why.evaluate((section) => {
		const box = section.getBoundingClientRect();
		return [...section.querySelectorAll("h2, p, span, img, svg")]
			.filter((el) => {
				const own = el.getBoundingClientRect();
				return (
					own.right > box.right + 1 ||
					own.bottom > box.bottom + 1 ||
					el.scrollWidth > el.clientWidth + 1
				);
			})
			.filter((el) => el.clientWidth > 0)
			.map((el) => `${el.tagName}:${el.textContent}`);
	});
	expect(problems, `reasons at ${page.viewportSize()?.width}px`).toEqual([]);
}

/** Each line to the chart starts under its own play, also in the next map. */
async function expectLinesFromPlays(page: Page) {
	const why = page.getByRole("region", { name: /^Por qué / });
	await expect
		.poll(() =>
			why.evaluate((section) => {
				const svg = section.querySelector('svg[viewBox="0 0 100 10"]');
				const box = svg?.getBoundingClientRect();
				const leads = [...section.querySelectorAll("[data-lead]")];
				const lines = [...(svg?.querySelectorAll("path") ?? [])];
				if (!box || !lines.length || lines.length !== leads.length)
					return ["no lines"];
				return lines.flatMap((line, i) => {
					const from = /^M([\d.]+)/.exec(line.getAttribute("d") ?? "")?.[1];
					const lead = leads[i]?.getBoundingClientRect();
					if (!lead) return ["no play"];
					const start = box.left + (Number(from) * box.width) / 100;
					const gap = Math.round(start - lead.left - lead.width / 2);
					return Math.abs(gap) > 1 ? [`${gap}px`] : [];
				});
			}),
		)
		.toEqual([]);
}

/** The names of the six souls, in Spanish and in English. */
const soulNames = [es, en].flatMap((catalog) =>
	DRAKES.map((drake) => catalog[`draft.match.drake.soulTitle.${drake}`]),
);

/**
 * #913: with four dragons, any soul stays inside its cell, clear of the
 * figure, which keeps the middle, in a row as tall as the others.
 */
async function expectDragonNotesInside(page: Page) {
	const problems = await page
		.getByRole("table", { name: "Resumen de equipo" })
		.evaluate((table, names) => {
			const contentOf = (el: Element) => {
				const range = document.createRange();
				range.selectNodeContents(el);
				return range.getBoundingClientRect();
			};
			const out: string[] = [];
			const cells = [...table.querySelectorAll("td")].filter((cell) =>
				cell.querySelector("[data-drake]"),
			);
			if (cells.length !== 2) out.push(`${cells.length} cells with dragons`);
			for (const cell of cells) {
				const figure = cell.querySelector("[data-value]");
				const soul = figure?.nextElementSibling;
				const icons = [...cell.querySelectorAll("[data-drake]")];
				const other = cell.closest("tr")?.previousElementSibling;
				if (!figure || !soul || !other || icons.length !== 4) {
					out.push("a cell without its figure, soul or four dragons");
					continue;
				}
				const box = cell.getBoundingClientRect();
				const { paddingLeft, paddingRight } = getComputedStyle(cell);
				const left = box.left + Number.parseFloat(paddingLeft);
				const right = box.right - Number.parseFloat(paddingRight);
				const shown = soul.textContent;
				for (const name of names) {
					soul.textContent = name;
					const value = contentOf(figure);
					const text = contentOf(soul);
					const first = icons[0]?.getBoundingClientRect().left ?? 0;
					const last = icons.at(-1)?.getBoundingClientRect().right ?? 0;
					const off = (value.left + value.right - box.left - box.right) / 2;
					if (Math.abs(off) > 1)
						out.push(`${name}: the figure is ${off.toFixed(1)} px off`);
					if (text.right > right + 0.5)
						out.push(
							`${name}: ${(text.right - right).toFixed(1)} px past its cell`,
						);
					if (first < left - 0.5) out.push(`${name}: the icons leave the cell`);
					if (last > value.left || value.right > text.left)
						out.push(`${name}: a note touches the figure`);
					const taller =
						(cell.closest("tr")?.offsetHeight ?? 0) -
						(other as HTMLElement).offsetHeight;
					if (taller > 1) out.push(`${name}: the row is ${taller} px taller`);
				}
				soul.textContent = shown;
			}
			return out;
		}, soulNames);
	expect(problems, `dragon notes at ${page.viewportSize()?.width}px`).toEqual(
		[],
	);
}

/** How far the window and the main area scroll; zero when everything fits. */
const overflow = (page: Page) =>
	page.evaluate(() => {
		const main = document.querySelector("main");
		return {
			page: document.documentElement.scrollHeight - innerHeight,
			main: main ? main.scrollHeight - main.clientHeight : 0,
		};
	});

async function expectToFit(page: Page) {
	expect(await overflow(page)).toEqual({ page: 0, main: 0 });
}

/** #507: the five mirrored rows of the differences by role, whole and unclipped. */
async function expectGapsToFit(page: Page, seen: Set<string>) {
	const gaps = page.getByRole("table", { name: "Diferencias por rol" });
	await expect(gaps.locator("tr[data-role]")).toHaveCount(5);
	await expect(gaps).toBeInViewport({ ratio: 1 });
	const clipped = await gaps.evaluate((table) => {
		const section = table.closest("section");
		return section ? section.scrollHeight - section.clientHeight : -1;
	});
	expect(clipped).toBe(0);
	const names = gaps.locator("tr[data-role] [data-tooltip-heading] > span");
	await expect(names).toHaveCount(20);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	const measurements = await names.evaluateAll((elements) =>
		elements.map(({ textContent, scrollWidth, clientWidth }) => ({
			textContent,
			scrollWidth,
			clientWidth,
		})),
	);
	for (const { textContent } of measurements)
		if (textContent) seen.add(textContent);
	expect(
		measurements.filter(
			({ scrollWidth, clientWidth }) => scrollWidth > clientWidth,
		),
		`clipped role-gap names at ${page.viewportSize()?.width}px`,
	).toEqual([]);
	await expectGapsAligned(page);
}

/**
 * #1016: the centre of the differences is one column in every row. The bars
 * start at the same edges, and each side's amounts line up, whatever the size.
 */
async function expectGapsAligned(page: Page) {
	const spread = await page
		.getByRole("table", { name: "Diferencias por rol" })
		.evaluate((table) => {
			// The teams may swap places (the series order), so the groups are by
			// position: the bars of the left half end at the same edge, those of
			// the right half start at the same edge.
			const middle =
				table.getBoundingClientRect().left +
				table.getBoundingClientRect().width / 2;
			const edges = (selector: string, half: "left" | "right") => {
				const xs = [...table.querySelectorAll(selector)]
					.filter((el) => {
						const box = el.getBoundingClientRect();
						return (box.left + box.right) / 2 < middle === (half === "left");
					})
					.map(
						(el) =>
							el.getBoundingClientRect()[half === "left" ? "right" : "left"],
					);
				return xs.length > 0
					? Math.round(Math.max(...xs) - Math.min(...xs))
					: -1;
			};
			return {
				leftBars: edges("[data-bar]", "left"),
				rightBars: edges("[data-bar]", "right"),
				leftAmounts: edges("[data-amount]", "left"),
				rightAmounts: edges("[data-amount]", "right"),
			};
		});
	// A side with no lead in any row has nothing to align (-1).
	for (const [key, value] of Object.entries(spread))
		expect(
			value,
			`${key} spread at ${page.viewportSize()?.width}px`,
		).toBeLessThanOrEqual(1);
	expect(Math.max(...Object.values(spread))).toBeGreaterThanOrEqual(0);
}

/** #366: no name, figure or badge in the map's summary and damage bars is cut short. */
async function expectNoTruncation(page: Page) {
	const cut = await page
		.getByRole("table", { name: "Resumen de equipo" })
		.locator("xpath=..")
		.evaluate((section) =>
			[...section.querySelectorAll("td, th, li, li *, th *, td *")]
				// Visually hidden labels are clipped on purpose.
				.filter((el) => !el.closest(".sr-only"))
				.filter((el) => el.scrollWidth > el.clientWidth + 1)
				.map((el) => `${el.tagName}:${el.textContent}`),
		);
	expect(cut).toEqual([]);
}

/** #536: every key moment in the series recap reads whole, wrapped if needed. */
async function expectKeyMomentsWhole(page: Page) {
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	const moments = await page
		.getByRole("table", { name: "Recorrido de la serie" })
		.evaluate((table) =>
			[...table.querySelectorAll("tbody tr")].map((row) => {
				// Map, winner, score, key moment, length, open.
				const cell = row.children[3];
				return {
					text: cell?.textContent ?? "",
					clipped: [...(cell?.querySelectorAll("*") ?? [])]
						.filter((el) => !el.closest(".sr-only"))
						.filter((el) => el.scrollWidth > el.clientWidth + 1)
						.map((el) => el.textContent),
				};
			}),
		);
	expect(
		moments.some(({ text }) =>
			Object.values(longTeamNames).some((name) => text.includes(name)),
		),
		"a key moment names a team with a long name",
	).toBe(true);
	expect(
		moments.flatMap(({ clipped }) => clipped),
		`clipped key moments at ${page.viewportSize()?.width}px`,
	).toEqual([]);
}

/**
 * #1080: in the team summary each label sits between the two values of its
 * row, blue on the left, and rows and damage bars stay inside the panel.
 */
async function expectSummaryFacing(page: Page) {
	const problems = await page
		.getByRole("table", { name: "Resumen de equipo" })
		.evaluate((table) => {
			const panel = table.closest("section")?.getBoundingClientRect();
			const out: string[] = [];
			for (const row of table.querySelectorAll("tbody tr")) {
				const [blue, label, red] = [...row.children].map((c) =>
					c.getBoundingClientRect(),
				);
				if (!blue || !label || !red || !panel) continue;
				if (!(blue.right <= label.left + 1 && label.right <= red.left + 1))
					out.push(`row ${row.textContent} is not blue, label, red`);
				if (red.right > panel.right + 1 || blue.left < panel.left - 1)
					out.push(`row ${row.textContent} leaves the panel`);
			}
			const list = table.parentElement?.querySelector("ol");
			for (const bar of list?.querySelectorAll("[data-bar]") ?? []) {
				const box = bar.getBoundingClientRect();
				if (panel && (box.right > panel.right || box.left < panel.left))
					out.push("a damage bar leaves the panel");
			}
			return out;
		});
	expect(problems).toEqual([]);
}

/**
 * Review of #1152: each team's logo and name are centred over its own column of
 * values: the centre of the header's content is the centre of every value
 * below it (2 px), blue on the left and red on the right. The dragons' types
 * and soul go on the sides of their figure and never move it (#913).
 */
async function expectSummaryHeadersCentred(page: Page) {
	const problems = await page
		.getByRole("table", { name: "Resumen de equipo" })
		.evaluate((table) => {
			const centre = (el: Element) => {
				const range = document.createRange();
				range.selectNodeContents(el);
				const box = range.getBoundingClientRect();
				return (box.left + box.right) / 2;
			};
			const heads = [...table.querySelectorAll("thead th")];
			const out: string[] = [];
			if (heads.length !== 2) out.push(`${heads.length} headers`);
			heads.forEach((head, i) => {
				const at = centre(head);
				for (const row of table.querySelectorAll("tbody tr")) {
					const value = row.children[i === 0 ? 0 : 2];
					const text = value?.querySelector("[data-value]");
					if (!text) {
						out.push(`no value in ${row.textContent}`);
						continue;
					}
					const off = Math.abs(centre(text) - at);
					if (off > 2)
						out.push(
							`${head.textContent} is ${Math.round(off)} px off ${text.textContent}`,
						);
				}
			});
			return out;
		});
	expect(
		problems,
		`summary headers at ${page.viewportSize()?.width}px`,
	).toEqual([]);
}

/**
 * The K/D/A, damage and DPM columns of the damage block are centred: in each
 * team group the label and its values share one centre line (1 px), and each
 * value sits on the centre of its row, like the bar and the name.
 */
async function expectDamageColumnsCentred(page: Page) {
	const problems = await page
		.getByRole("list", { name: "Daño a campeones" })
		.evaluate((list) => {
			const centre = (el: Element) => {
				const range = document.createRange();
				range.selectNodeContents(el);
				const box = range.getBoundingClientRect();
				return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
			};
			const out: string[] = [];
			const heads = [...list.querySelectorAll("[data-team-head]")];
			if (heads.length !== 2) out.push(`${heads.length} team headers`);
			for (const head of heads) {
				const rows: Element[] = [];
				for (
					let next = head.nextElementSibling;
					next && !next.hasAttribute("data-team-head");
					next = next.nextElementSibling
				)
					rows.push(next);
				if (rows.length !== 5) out.push(`${rows.length} rows in a group`);
				for (const col of ["kda", "damage", "dpm"]) {
					const label = head.querySelector(`[data-col=${col}]`);
					if (!label) {
						out.push(`no ${col} label`);
						continue;
					}
					const labelX = centre(label).x;
					for (const row of rows) {
						const value = row.querySelector(`[data-col=${col}]`);
						const bar = row.querySelector("[data-bar]");
						if (!value || !bar) {
							out.push(`no ${col} value or bar`);
							continue;
						}
						const at = centre(value);
						if (Math.abs(at.x - labelX) > 1)
							out.push(
								`${col} off by ${Math.round(Math.abs(at.x - labelX))} px`,
							);
						const barBox = bar.getBoundingClientRect();
						const barY = (barBox.top + barBox.bottom) / 2;
						if (Math.abs(at.y - barY) > 1)
							out.push(
								`${col} is ${Math.round(Math.abs(at.y - barY))} px off its row`,
							);
					}
				}
			}
			return out;
		});
	expect(problems, `damage columns at ${page.viewportSize()?.width}px`).toEqual(
		[],
	);
}

/**
 * Vertical centring of what a row holds (runs in the page): the content of
 * every cell, and its icon next to its text, share the centre line of the
 * row (1 px). `summary` reads the team summary rows, `dialog` the label row
 * of each team of the full table.
 */
function centringProblems(table: Element, kind: string) {
	const mid = (box: DOMRect) => (box.top + box.bottom) / 2;
	const boxOf = (el: Node) => {
		const range = document.createRange();
		range.selectNodeContents(el);
		return range.getBoundingClientRect();
	};
	// Text and icons only: visually hidden labels do not count.
	const parts = (el: Element) => {
		const boxes: { box: DOMRect; icon: boolean }[] = [];
		const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			if (n.textContent?.trim() && !n.parentElement?.closest(".sr-only"))
				boxes.push({ box: boxOf(n), icon: false });
		}
		for (const icon of el.querySelectorAll("svg, img"))
			boxes.push({ box: icon.getBoundingClientRect(), icon: true });
		return boxes;
	};
	const rows =
		kind === "summary"
			? [...table.querySelectorAll("tbody tr")]
			: [...table.querySelectorAll("tbody")].flatMap((group) =>
					group.firstElementChild ? [group.firstElementChild] : [],
				);
	const out: string[] = [];
	for (const row of rows) {
		const box = row.getBoundingClientRect();
		const edge =
			Number.parseFloat(getComputedStyle(row).borderBottomWidth) || 0;
		const centre = (box.top + box.bottom - edge) / 2;
		for (const cell of row.children) {
			const name = cell.textContent?.trim() ?? "";
			const found = parts(cell);
			if (found.length === 0) continue;
			const top = Math.min(...found.map(({ box }) => box.top));
			const bottom = Math.max(...found.map(({ box }) => box.bottom));
			const at = (top + bottom) / 2;
			if (Math.abs(at - centre) > 1)
				out.push(
					`${name} is ${(at - centre).toFixed(1)} px off the row centre`,
				);
			const icon = found.find((part) => part.icon);
			const text = found.find((part) => !part.icon);
			if (icon && text) {
				const gap = Math.abs(mid(icon.box) - mid(text.box));
				if (gap > 1)
					out.push(`${name} icon and text differ by ${gap.toFixed(1)} px`);
			}
		}
	}
	return out;
}

/** The rows of the team summary have their values, label and icon centred. */
async function expectSummaryCentred(page: Page) {
	const problems = await page
		.getByRole("table", { name: "Resumen de equipo" })
		.evaluate(centringProblems, "summary");
	expect(problems, `summary rows at ${page.viewportSize()?.width}px`).toEqual(
		[],
	);
}

/** #1082: the gold chart of the map is whole in the window, both teams named. */
async function expectGoldChart(page: Page) {
	const chart = page.getByRole("img", { name: /^Ventaja de oro por minuto/ });
	await expect(chart).toBeInViewport({ ratio: 1 });
	const figure = page.locator("figure").filter({ has: chart });
	await expect(figure).toBeInViewport({ ratio: 1 });
	const box = await chart.boundingBox();
	// Tall enough to read: the plot is never squashed flat.
	expect(
		box?.height ?? 0,
		`gold chart at ${page.viewportSize()?.width}px`,
	).toBeGreaterThanOrEqual(60);
	await expect(figure.locator("[data-team-label]")).toHaveCount(2);
	await expect(page.getByText("Disputas decisivas")).toHaveCount(0);
}

/** #1079: the full table opens in a dialog that fits the window. */
async function expectDialogToFit(page: Page) {
	await page.getByRole("button", { name: "Todas las estadísticas" }).click();
	const popup = page.locator("[data-slot=alert-dialog]");
	await expect(popup).toBeVisible();
	await expect(
		popup.getByRole("table", { name: /^Estadísticas/ }),
	).toBeVisible();
	await expect(popup).toBeInViewport({ ratio: 1 });
	// #1174: CS and CS per minute fit without a horizontal scroll.
	const table = popup.getByRole("table", { name: /^Estadísticas/ });
	await expect(table.getByRole("columnheader", { name: "CS/min" })).toHaveCount(
		2,
	);
	// #1300: GD@15 and solo kills fit as well.
	await expect(table.getByRole("columnheader", { name: "GD@15" })).toHaveCount(
		2,
	);
	await expect(
		table.getByRole("columnheader", { name: "Solo kills" }),
	).toHaveCount(2);
	const overflow = await table.evaluate((el) => {
		const box = el.parentElement;
		return box ? box.scrollWidth - box.clientWidth : 0;
	});
	expect(
		overflow,
		`dialog table overflow at ${page.viewportSize()?.width}px`,
	).toBeLessThanOrEqual(0);
	// The label row of each team: labels, icons, logo and name on one centre line.
	const problems = await popup
		.getByRole("table", { name: /^Estadísticas/ })
		.evaluate(centringProblems, "dialog");
	expect(
		problems,
		`dialog header rows at ${page.viewportSize()?.width}px`,
	).toEqual([]);
	await page.getByRole("button", { name: "Cerrar" }).click();
	await expect(popup).toBeHidden();
}

test("#259 #310 #524: the setup, match and results fit the supported test sizes", async ({
	electronApp,
	appWindow,
}) => {
	test.setTimeout(240_000);
	await useLongNames(electronApp);
	await useWidestDragons(electronApp);
	await useLongestReasons(electronApp);
	await appWindow.reload();
	const seen = new Set<string>();
	// The default window size; the compositor may tile the window otherwise.
	await appWindow.setViewportSize({ width: 1366, height: 768 });
	let checked = 0;
	await playQuickDraftBo5(
		electronApp,
		appWindow,
		async (screen) => {
			if (screen === "setup") {
				await expectToFit(appWindow);
				checked++;
			}
			if (screen === "game-plan") {
				// #1085: every lever's reasons (keyword chips) fit, whole.
				for (const size of sizes) {
					await appWindow.setViewportSize(size);
					await expectToFit(appWindow);
					const lists = appWindow.getByRole("list", {
						name: "Por qué este plan",
					});
					expect(await lists.count()).toBeGreaterThan(0);
					for (const list of await lists.all())
						await expect(list).toBeInViewport({ ratio: 1 });
					await expect(
						appWindow.getByRole("button", { name: "Jugar" }),
					).toBeInViewport({ ratio: 1 });
				}
				await appWindow.setViewportSize({ width: 1366, height: 768 });
				checked++;
			}
			if (screen === "match") {
				await expectToFit(appWindow);
				for (const team of ["Forge", "Shoal"])
					await expect(
						appWindow.getByRole("region", {
							name: `Estructuras y objetivos de ${team}`,
						}),
					).toBeInViewport({ ratio: 1 });
				checked++;
			}
			if (screen === "game-result") {
				await expectToFit(appWindow);
				for (const size of sizes) {
					await appWindow.setViewportSize(size);
					await expectToFit(appWindow);
					await expectGapsToFit(appWindow, seen);
					await expectReasonsWhole(appWindow);
					await expectLinesFromPlays(appWindow);
					await expectNoTruncation(appWindow);
					await expectSummaryFacing(appWindow);
					await expectSummaryHeadersCentred(appWindow);
					await expectDragonNotesInside(appWindow);
					await expectDamageColumnsCentred(appWindow);
					await expectSummaryCentred(appWindow);
					await expectGoldChart(appWindow);
					await expectDialogToFit(appWindow);
					// #380: the right column spans exactly the stats table's height.
					const edges = await appWindow.evaluate(() => {
						const chart = document.querySelector(
							'figure [role="img"][aria-label^="Ventaja de oro por minuto"]',
						);
						// The column's grid fills a box beside the stats (#1067).
						const column = chart?.closest("section")?.parentElement;
						const stats = column?.parentElement?.previousElementSibling;
						if (!column || !stats) return null;
						const a = stats.getBoundingClientRect();
						const b = column.getBoundingClientRect();
						const last = column.lastElementChild?.getBoundingClientRect();
						// `|| 0`: a sub-pixel difference rounds to -0, which is still flush.
						return {
							top: Math.round(a.top - b.top) || 0,
							bottom: Math.round(a.bottom - b.bottom) || 0,
							lastBottom: Math.round((last?.bottom ?? 0) - b.bottom) || 0,
						};
					});
					expect(edges).toEqual({ top: 0, bottom: 0, lastBottom: 0 });
				}
				checked++;
			}
			if (screen !== "series-result") return;
			// #1295: the MVP's name carries no flag any more.
			const mvp = appWindow
				.getByRole("region", { name: "MVP de la serie" })
				.getByRole("heading", { level: 2 });
			await expect(mvp).toBeVisible();
			await expect(mvp.getByRole("img")).toHaveCount(0);
			for (const size of sizes) {
				await appWindow.setViewportSize(size);
				await expectToFit(appWindow);
				await expectGapsToFit(appWindow, seen);
			}
			const maps = appWindow.getByRole("tab", { name: /^Mapa \d$/ });
			for (const map of await maps.all()) {
				await map.click();
				await expect(map).toHaveAttribute("aria-selected", "true");
				// Before any change of size, which measures the plays again.
				await expectLinesFromPlays(appWindow);
				for (const size of sizes) {
					await appWindow.setViewportSize(size);
					await expectToFit(appWindow);
					await expectGapsToFit(appWindow, seen);
					await expectReasonsWhole(appWindow);
					await expectLinesFromPlays(appWindow);
					await expectNoTruncation(appWindow);
					await expectSummaryFacing(appWindow);
					await expectSummaryHeadersCentred(appWindow);
					await expectDragonNotesInside(appWindow);
					await expectDamageColumnsCentred(appWindow);
					await expectSummaryCentred(appWindow);
					await expectDialogToFit(appWindow);
				}
			}
			checked++;
		},
		async () => {
			for (const size of sizes) {
				await appWindow.setViewportSize(size);
				await expectToFit(appWindow);
			}
		},
	);
	expect(checked).toBe(5);
	expect([...seen]).toEqual(expect.arrayContaining(championNames));
});

test("#536: the key moments read whole with the longest team names", async ({
	electronApp,
	appWindow,
}) => {
	test.setTimeout(240_000);
	await useLongNames(electronApp, longTeamNames);
	await appWindow.reload();
	await appWindow.setViewportSize({ width: 1366, height: 768 });
	let checked = false;
	await playQuickDraftBo5(
		electronApp,
		appWindow,
		async (screen) => {
			if (screen !== "series-result") return;
			for (const size of sizes) {
				await appWindow.setViewportSize(size);
				await expectToFit(appWindow);
				await expectKeyMomentsWhole(appWindow);
			}
			checked = true;
		},
		undefined,
		[longTeamNames.Forge ?? "", longTeamNames.Shoal ?? ""],
	);
	expect(checked).toBe(true);
});

test("#572: the match fits with the longest team names", async ({
	electronApp,
	appWindow,
}) => {
	test.setTimeout(240_000);
	await useLongNames(electronApp, longTeamNames);
	await appWindow.reload();
	await appWindow.setViewportSize({ width: 1366, height: 768 });
	let checked = false;
	await playQuickDraftBo5(
		electronApp,
		appWindow,
		async (screen) => {
			if (screen !== "match") return;
			for (const size of sizes) {
				await appWindow.setViewportSize(size);
				await expectToFit(appWindow);
				for (const team of Object.values(longTeamNames))
					await expect(
						appWindow.getByRole("region", {
							name: `Estructuras y objetivos de ${team}`,
						}),
					).toBeInViewport({ ratio: 1 });
			}
			checked = true;
		},
		undefined,
		[longTeamNames.Forge ?? "", longTeamNames.Shoal ?? ""],
	);
	expect(checked).toBe(true);
});
