import type { Page } from "@playwright/test";
import type { CoreBridge } from "../src/main/core-bridge";
import { expect, launchApp, test } from "./fixtures";
import { pauseOnDeath } from "./match-death";
import { prepareDraft } from "./match-draft";

declare const riftCore: CoreBridge;
declare const releaseMatchPlay: () => void;

/**
 * Both team panels are whole on screen, each titled by its logo alone (#1049):
 * the logo is whole inside its panel and no cut-off name is left.
 */
async function expectTeamPanelsInView(page: Page) {
	for (const team of ["Forge", "Shoal"]) {
		const panel = page.getByRole("region", {
			name: `Estructuras y objetivos de ${team}`,
		});
		await expect(panel).toBeInViewport({ ratio: 1 });
		const logo = panel.getByRole("img", { name: team });
		await expect(logo).toBeInViewport({ ratio: 1 });
		const [box, area] = await Promise.all([
			logo.boundingBox(),
			panel.boundingBox(),
		]);
		if (!box || !area) throw new Error(`Missing ${team} panel`);
		expect(box.x).toBeGreaterThanOrEqual(area.x - 1);
		expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width + 1);
		expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
			0,
		);
		await expect(panel).not.toContainText(team);
	}
}

/**
 * The face to face fits whole without page scroll, with compact portraits,
 * rows of 56 px or more, names in their team's colour (#1088), white K/D/A, and
 * the long handle set above never moves a column.
 */
async function expectBigFaceToFace(page: Page) {
	const faceToFace = page.getByRole("table", { name: "Cara a cara" });
	await expect(faceToFace).toBeInViewport({ ratio: 1 });
	const measure = await page.evaluate(() => {
		const table = document.querySelector("table[aria-label='Cara a cara']");
		if (!table) throw new Error("Missing face to face");
		const main = document.querySelector("main");
		const box = (el: Element | null) => el?.getBoundingClientRect();
		const text = getComputedStyle(document.body).color;
		const cells = [...table.querySelectorAll("[data-lane-player]")];
		return {
			scroll: Math.max(
				document.documentElement.scrollHeight - innerHeight,
				main ? main.scrollHeight - main.clientHeight : 0,
			),
			rows: [...table.querySelectorAll("tbody tr")].map(
				(row) => row.getBoundingClientRect().height,
			),
			photos: cells.map(
				(c) => box(c.querySelector("[data-part=photo] > *"))?.height ?? 0,
			),
			badges: cells.map(
				(c) =>
					box(c.querySelector("[data-part=champion] [role=img]"))?.height ?? 0,
			),
			names: cells.map((c) => {
				// #1088: names take their team's colour; the text colour is for K/D/A.
				const handle = c.querySelector("[data-part=name] > span");
				const side = c.closest("[data-side]");
				return handle && side ? getComputedStyle(handle).color !== text : false;
			}),
			// #510: the final vision score, only in the jungle and support rows.
			vision: [...table.querySelectorAll("tbody tr")].map(
				(row) => row.querySelectorAll("[data-vision]").length,
			),
			kda: [...table.querySelectorAll("tbody td")]
				.filter((td) => /^\d+\/\d+\/\d+$/.test(td.textContent ?? ""))
				.map((td) => getComputedStyle(td).color === text),
			columns: ["blue", "red"].flatMap((side) =>
				["photo", "champion", "spells", "name"].map((part) => {
					const xs = [
						...table.querySelectorAll(
							`[data-side=${side}] [data-part=${part}]`,
						),
					].map((el) => el.getBoundingClientRect().left);
					return Math.max(...xs) - Math.min(...xs);
				}),
			),
		};
	});
	expect(measure.scroll).toBeLessThanOrEqual(0);
	expect(measure.rows).toHaveLength(5);
	for (const row of measure.rows) expect(row).toBeGreaterThanOrEqual(56);
	for (const photo of measure.photos) expect(photo).toBeGreaterThanOrEqual(32);
	for (const badge of measure.badges) expect(badge).toBeGreaterThanOrEqual(19);
	expect(measure.names).toEqual(Array(10).fill(true));
	expect(measure.kda).toEqual(Array(10).fill(true));
	expect(measure.vision).toEqual([0, 2, 0, 0, 2]);
	// Pictures and name blocks sit in fixed tracks: none of them moves (#548).
	for (const spread of measure.columns) expect(spread).toBeLessThanOrEqual(1);
	await expectColumnsAligned(page);
	await expectHeaderIconsCentred(page);
}

/** #589: each stat header's icon is centred over its label (±1 px). */
async function expectHeaderIconsCentred(page: Page) {
	const offsets = await page.evaluate(() => {
		const table = document.querySelector("table[aria-label='Cara a cara']");
		if (!table) throw new Error("Missing face to face");
		const headers = [...table.querySelectorAll("thead th[scope=col]")].filter(
			(th) => th.querySelector("img, svg"),
		);
		return headers.map((th) => {
			const icon = th.querySelector("img, svg")?.getBoundingClientRect();
			const walker = document.createTreeWalker(th, NodeFilter.SHOW_TEXT);
			let label: DOMRect | undefined;
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				if (!node.textContent?.trim()) continue;
				const range = document.createRange();
				range.selectNodeContents(node);
				label = range.getBoundingClientRect();
			}
			if (!icon || !label) throw new Error("Missing icon or label");
			return {
				label: th.textContent,
				offset: icon.left + icon.width / 2 - (label.left + label.width / 2),
			};
		});
	});
	expect(offsets).toHaveLength(6);
	for (const { offset } of offsets)
		expect(Math.abs(offset), JSON.stringify(offsets)).toBeLessThanOrEqual(1);
}

/**
 * Every player name shows at least its first 10 characters (#1086): the
 * widest sample of that length is measured in the name's own font against
 * its real room. The full handle stays in the tooltip.
 */
async function expectNameRoom(page: Page) {
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	const rooms = await page.evaluate(() => {
		const canvas = document.createElement("canvas").getContext("2d");
		if (!canvas) throw new Error("Missing canvas context");
		const names = document.querySelectorAll(
			"table[aria-label='Cara a cara'] [data-part=name] > span:first-child",
		);
		return [...names].map((name) => {
			const style = getComputedStyle(name);
			canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
			return {
				width: innerWidth,
				// The name block's content box: its padding is not room for text (#1202).
				available: (() => {
					const block = name.parentElement ?? name;
					const pad = getComputedStyle(block);
					return (
						block.getBoundingClientRect().width -
						Number.parseFloat(pad.paddingLeft) -
						Number.parseFloat(pad.paddingRight)
					);
				})(),
				needed: canvas.measureText("Emberjawxy").width,
			};
		});
	});
	expect(rooms).toHaveLength(10);
	for (const { width, available, needed } of rooms)
		expect(
			available + 1,
			`10 characters of a name at ${width}px`,
		).toBeGreaterThanOrEqual(needed);
}

/**
 * The cooldown text never covers its spell icon or the champion badge, and
 * the champion name under every player shows whole, vision score included
 * (#1086).
 */
async function expectSpellTextAndChampionClear(page: Page) {
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	const found = await page.evaluate(() => {
		const table = document.querySelector("table[aria-label='Cara a cara']");
		if (!table) throw new Error("Missing face to face");
		const hit = (a: DOMRect, b: DOMRect) =>
			Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
			Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
		const clocks = [...table.querySelectorAll("[data-cooldown]")].map(
			(clock) => {
				const text = document.createRange();
				text.selectNodeContents(clock);
				const box = text.getBoundingClientRect();
				const icon = clock
					.closest("[data-spell]")
					?.querySelector("[data-dim]")
					?.getBoundingClientRect();
				const badge = clock
					.closest("[data-lane-player]")
					?.querySelector("[data-part=champion]")
					?.getBoundingClientRect();
				const track = clock
					.closest("[data-part=spells]")
					?.getBoundingClientRect();
				if (!icon || !badge || !track)
					throw new Error("Missing icon, badge or track");
				// #1202 review: centred over its icon, inside the spell track.
				return {
					centred:
						Math.abs(
							(box.left + box.right) / 2 - (icon.left + icon.right) / 2,
						) <= 1 &&
						Math.abs(
							(box.top + box.bottom) / 2 - (icon.top + icon.bottom) / 2,
						) <= 1,
					inside:
						box.left >= track.left - 0.5 && box.right <= track.right + 0.5,
					badge: hit(box, badge),
				};
			},
		);
		// #1202 review: the champion is named by its badge, not again as text.
		const champions = table.querySelectorAll(
			"[data-part=name] > span[aria-hidden]:not([data-vision])",
		).length;
		// #1202: the level has its own column, nothing of it by the portrait.
		const levels = table.querySelectorAll(
			"[data-lane-player] [data-level]",
		).length;
		// The six item slots stay inside the name track (#1202).
		const items = [
			...table.querySelectorAll("[data-part=name] [role=group]"),
		].map((group) => {
			const box = group.getBoundingClientRect();
			const name = group.closest("[data-part=name]")?.getBoundingClientRect();
			if (!name) throw new Error("Missing name");
			return box.left >= name.left - 0.5 && box.right <= name.right + 0.5;
		});
		// #1202 review: 8 px or more between the name block's text or items
		// and the spell column, and between them and the level column.
		const gaps = [...table.querySelectorAll("[data-lane-player]")].flatMap(
			(cell) => {
				const blue =
					cell.closest("[data-side]")?.getAttribute("data-side") === "blue";
				const spells = cell
					.querySelector("[data-part=spells]")
					?.getBoundingClientRect();
				const row = cell.closest("tr");
				const cells = [...(row?.children ?? [])];
				const td = cell.closest("td");
				const level = td
					? cells[cells.indexOf(td) + (blue ? 1 : -1)]?.getBoundingClientRect()
					: undefined;
				const parts = [
					cell.querySelector("[data-part=name] > span"),
					cell.querySelector("[data-part=name] [role=group]"),
				].flatMap((el) => {
					if (!el) return [];
					// The painted text, cut to its box when a long name is truncated.
					const range = document.createRange();
					range.selectNodeContents(el);
					const text = range.getBoundingClientRect();
					const own = el.getBoundingClientRect();
					return [
						{
							left: Math.max(text.left, own.left),
							right: Math.min(text.right, own.right),
						},
					];
				});
				if (!spells || !level) throw new Error("Missing spells or level");
				return parts.map((box) =>
					blue
						? Math.min(box.left - spells.right, level.left - box.right)
						: Math.min(spells.left - box.right, box.left - level.right),
				);
			},
		);
		return { width: innerWidth, clocks, champions, levels, items, gaps };
	});
	expect(found.clocks.length).toBeGreaterThan(0);
	for (const { centred, inside, badge } of found.clocks) {
		expect(centred, `Cooldown text off its icon at ${found.width}px`).toBe(
			true,
		);
		expect(inside, `Cooldown text out of its track at ${found.width}px`).toBe(
			true,
		);
		expect(badge, `Cooldown text touches the badge at ${found.width}px`).toBe(
			false,
		);
	}
	expect(found.champions).toBe(0);
	expect(found.levels).toBe(0);
	expect(found.gaps.length).toBeGreaterThanOrEqual(10);
	for (const gap of found.gaps)
		expect(gap, `Name block gap at ${found.width}px`).toBeGreaterThanOrEqual(
			7.5,
		);
	expect(found.items, `Items outside the name at ${found.width}px`).toEqual(
		Array(10).fill(true),
	);
}

/** #1202 review: the photo and the two spells stacked share top and bottom (±1 px). */
async function expectPhotoMatchesSpells(page: Page) {
	const found = await page.evaluate(() => {
		const table = document.querySelector("table[aria-label='Cara a cara']");
		if (!table) throw new Error("Missing face to face");
		return [...table.querySelectorAll("[data-lane-player]")].map((cell) => {
			const photo = cell
				.querySelector("[data-part=photo] [data-dim]")
				?.getBoundingClientRect();
			const spells = [
				...cell.querySelectorAll("[data-part=spells] [data-spell] [data-dim]"),
			].map((icon) => icon.getBoundingClientRect());
			const first = spells[0];
			const last = spells.at(-1);
			if (!photo || !first || !last || spells.length !== 2)
				throw new Error("Missing photo or spells");
			return {
				top: Math.abs(photo.top - first.top),
				bottom: Math.abs(photo.bottom - last.bottom),
			};
		});
	});
	const width = page.viewportSize()?.width;
	expect(found).toHaveLength(10);
	for (const { top, bottom } of found) {
		expect(top, `Photo top vs spells at ${width}px`).toBeLessThanOrEqual(1);
		expect(bottom, `Photo bottom vs spells at ${width}px`).toBeLessThanOrEqual(
			1,
		);
	}
}

/** The champion badge covers at most 20 % of the player's photo (#1086). */
async function expectPhotoVisible(page: Page) {
	const shares = await page.evaluate(() => {
		const table = document.querySelector("table[aria-label='Cara a cara']");
		if (!table) throw new Error("Missing face to face");
		return [...table.querySelectorAll("[data-lane-player]")].map((cell) => {
			const photo = cell
				.querySelector("[data-part=photo] [data-dim]")
				?.getBoundingClientRect();
			const badge = cell
				.querySelector("[data-part=champion]")
				?.getBoundingClientRect();
			if (!photo || !badge) throw new Error("Missing photo or badge");
			const countdown = cell
				.querySelector("[data-respawn]")
				?.getBoundingClientRect();
			// Square, tall enough for a portrait, with the countdown centred inside it, clear of the badge.
			const shape = {
				ratio: photo.width / photo.height,
				height: photo.height,
				beside: countdown
					? countdown.left >= photo.left - 1 &&
						countdown.right <= photo.right + 1 &&
						countdown.top >= photo.top - 1 &&
						countdown.bottom <= photo.bottom + 1 &&
						Math.abs(
							countdown.left +
								countdown.width / 2 -
								(photo.left + photo.width / 2),
						) <= 3 &&
						Math.abs(
							countdown.top +
								countdown.height / 2 -
								(photo.top + photo.height / 2),
						) <= 3 &&
						(Math.min(countdown.right, badge.right) <=
							Math.max(countdown.left, badge.left) ||
							Math.min(countdown.bottom, badge.bottom) <=
								Math.max(countdown.top, badge.top))
					: true,
			};
			const initials = cell.querySelector("[data-part=champion] [role=img]");
			if (initials?.textContent?.trim()) {
				const range = document.createRange();
				range.selectNodeContents(initials);
				const text = range.getBoundingClientRect();
				const frame = initials.getBoundingClientRect();
				if (text.left < frame.left - 0.5 || text.right > frame.right + 0.5)
					return { width: innerWidth, share: 1, ...shape };
			}
			const w =
				Math.min(photo.right, badge.right) - Math.max(photo.left, badge.left);
			const h =
				Math.min(photo.bottom, badge.bottom) - Math.max(photo.top, badge.top);
			return {
				...shape,
				width: innerWidth,
				share: (Math.max(0, w) * Math.max(0, h)) / (photo.width * photo.height),
			};
		});
	});
	expect(shares).toHaveLength(10);
	for (const { width, ratio, height, beside } of shares) {
		expect(
			Math.abs(ratio - 1),
			`Photo is square at ${width}px`,
		).toBeLessThanOrEqual(0.05);
		expect(height, `Photo height at ${width}px`).toBeGreaterThanOrEqual(40);
		expect(
			beside,
			`Countdown centred inside the photo, clear of the badge at ${width}px`,
		).toBe(true);
	}
	for (const { width, share } of shares)
		expect(share, `Badge covers the photo at ${width}px`).toBeLessThanOrEqual(
			0.2,
		);
}

/**
 * The right column keeps working when the face to face takes width from it
 * (#1086): the gold chart's texts stay inside its panel and the events list
 * does not scroll sideways.
 */
async function expectRightColumnFits(page: Page) {
	const found = await page.evaluate(() => {
		const figure = document.querySelector("figure");
		const list = document.querySelector("ol[aria-label='Eventos']");
		if (!figure || !list) throw new Error("Missing right column");
		const box = figure.getBoundingClientRect();
		const outside: string[] = [];
		const walker = document.createTreeWalker(figure, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			if (!node.textContent?.trim()) continue;
			const range = document.createRange();
			range.selectNodeContents(node);
			const r = range.getBoundingClientRect();
			if (r.left < box.left - 1 || r.right > box.right + 1)
				outside.push(node.textContent.trim());
		}
		const panel = list.closest("section");
		return {
			width: innerWidth,
			outside,
			eventsOverflow: list.scrollWidth - list.clientWidth,
			panelOverflow: panel ? panel.scrollWidth - panel.clientWidth : 0,
		};
	});
	expect(found.outside, `Chart texts clipped at ${found.width}px`).toEqual([]);
	expect(
		found.eventsOverflow,
		`Events overflow at ${found.width}px`,
	).toBeLessThanOrEqual(0);
	expect(
		found.panelOverflow,
		`Events panel overflow at ${found.width}px`,
	).toBeLessThanOrEqual(0);
}

/** Cell edges stay fixed and the visible content shares the header's centre. */
async function expectColumnsAligned(page: Page) {
	const { width, edges } = await page.evaluate(() => {
		const table = document.querySelector("table[aria-label='Cara a cara']");
		if (!table) throw new Error("Missing face to face");
		/** Boxes of an element's painted text; what only a screen reader gets has none. */
		const textBoxes = (el: Element) => {
			const rects: DOMRect[] = [];
			const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				if (
					!node.textContent?.trim() ||
					node.parentElement?.closest(".sr-only")
				)
					continue;
				const range = document.createRange();
				range.selectNodeContents(node);
				rects.push(range.getBoundingClientRect());
			}
			return rects;
		};
		/** Painted extent of an element's text and icons, clipped to its box. */
		const extent = (el: Element, icons = true) => {
			const clip = el.getBoundingClientRect();
			const rects = textBoxes(el);
			if (icons)
				for (const svg of el.querySelectorAll("svg"))
					rects.push(svg.getBoundingClientRect());
			return {
				left: Math.max(clip.left, Math.min(...rects.map((r) => r.left))),
				right: Math.min(clip.right, Math.max(...rects.map((r) => r.right))),
			};
		};
		const headers = [...table.querySelectorAll("thead tr:last-child th")];
		const rows = [...table.querySelectorAll("tbody tr")];
		// Columns: player, level (#1202), K/D/A, CS, gold, lane, and mirrored.
		const centre = ({ left, right }: { left: number; right: number }) =>
			(left + right) / 2;
		const column = (index: number) => {
			const header = headers[index];
			if (!header) throw new Error(`Missing header ${index}`);
			const headerBox = header.getBoundingClientRect();
			const player = index === 0 || index === headers.length - 1;
			const lane = index === (headers.length - 1) / 2;
			const label = header.textContent;
			const cells = rows.map((row, rowIndex) => {
				const cell = row.children[index];
				if (!cell) throw new Error(`Missing cell ${index}`);
				const target = player
					? cell.querySelector("[data-part=name] > span")
					: lane
						? cell.firstElementChild?.firstElementChild
						: cell;
				if (!target) throw new Error(`Missing cell ${index}`);
				const box = cell.getBoundingClientRect();
				const figure = player || lane ? null : cell.firstElementChild;
				let overflow = 0;
				let numericStyle: string | undefined;
				if (figure) {
					numericStyle = getComputedStyle(figure).fontVariantNumeric;
					// Include a late-game value alongside the simulation's actual figures.
					const sample =
						label === "K/D/A"
							? "12/10/18"
							: label === "CS"
								? "427"
								: label === "Nv"
									? "18"
									: "28.914";
					const nodes = [...figure.childNodes];
					if (rowIndex === 0) figure.textContent = sample;
					const content = figure.getBoundingClientRect();
					overflow = Math.max(
						...textBoxes(figure).flatMap(({ left, right }) => [
							content.left - left,
							right - content.right,
						]),
					);
					if (rowIndex === 0) figure.replaceChildren(...nodes);
				}
				return {
					contentCentre: centre(
						lane ? target.getBoundingClientRect() : extent(target),
					),
					leftOffset: box.left - headerBox.left,
					rightOffset: box.right - headerBox.right,
					trackCentre: centre(
						player && target.parentElement
							? target.parentElement.getBoundingClientRect()
							: box,
					),
					overflow,
					numericStyle,
				};
			});
			// The header's label and icon share a centre (#589).
			return { index, header: centre(extent(header, false)), cells };
		};
		return {
			width: innerWidth,
			edges: headers.map((_, index) => column(index)),
		};
	});
	expect(edges).toHaveLength(11);
	for (const { index, header, cells } of edges) {
		expect(cells).toHaveLength(5);
		for (const {
			contentCentre,
			leftOffset,
			rightOffset,
			trackCentre,
			overflow,
			numericStyle,
		} of cells) {
			const label = `Column ${index} at ${width}px`;
			expect(Math.abs(leftOffset), `${label} left edge`).toBeLessThanOrEqual(1);
			expect(Math.abs(rightOffset), `${label} right edge`).toBeLessThanOrEqual(
				1,
			);
			expect(
				Math.abs(contentCentre - header),
				`${label} visible content centre`,
			).toBeLessThanOrEqual(1);
			expect(
				Math.abs(trackCentre - header),
				`${label} header centred in its track`,
			).toBeLessThanOrEqual(1);
			expect(
				overflow,
				`${label} figure overflows its column`,
			).toBeLessThanOrEqual(1);
			if (numericStyle !== undefined)
				expect(numericStyle, `${label} figures`).toContain("tabular-nums");
		}
	}
}

test("replays a drafted game and continues to its result", async ({
	playwright,
}, testInfo) => {
	const app = await launchApp(
		{ playwright },
		{
			profileDir: testInfo.outputPath("profile"),
			systemLocale: "es-ES",
			env: { RIFT_E2E_CORE: "1" },
		},
	);
	try {
		const page = await app.firstWindow();
		await page.setViewportSize({ width: 1280, height: 720 });
		await page
			.getByRole("button", { name: "Draft rápido", exact: true })
			.click();
		await app.evaluate(prepareDraft);
		await page.getByRole("button", { name: "Empezar serie" }).click();
		const play = page.getByRole("button", { name: "Jugar", exact: true });
		await expect(play).toBeVisible();
		// Keep the simulation pending until the loading layout has been checked.
		await app.evaluate(() => {
			const { send } = riftCore;
			const canPlayMatch = new Promise<void>((resolve) => {
				Object.assign(globalThis, { releaseMatchPlay: resolve });
			});
			riftCore.send = async (request) => {
				if (JSON.parse(request).kind === "match.play") await canPlayMatch;
				return send(request);
			};
		});
		await play.click();
		const loading = page.getByRole("progressbar", {
			name: "Cargando la partida…",
		});
		await expect(loading).toBeVisible();
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1366, height: 768 },
			{ width: 1920, height: 1080 },
		]) {
			await page.setViewportSize(size);
			await expect(loading).toBeInViewport({ ratio: 1 });
			await expect(
				page.getByRole("heading", { name: "Mapa 1" }),
			).toBeInViewport();
			for (const team of ["Forge", "Shoal"])
				await expect(
					page.getByRole("img", { name: team, exact: true }),
				).toBeInViewport({
					ratio: 1,
				});
			expect(
				await page.evaluate(() => {
					const main = document.querySelector("main");
					return Math.max(
						document.documentElement.scrollHeight - innerHeight,
						document.documentElement.scrollWidth - innerWidth,
						main ? main.scrollHeight - main.clientHeight : 0,
						main ? main.scrollWidth - main.clientWidth : 0,
					);
				}),
			).toBeLessThanOrEqual(0);
		}
		await page.setViewportSize({ width: 1280, height: 720 });
		await app.evaluate(() => releaseMatchPlay());
		await expect(page.getByRole("timer")).toBeVisible();
		await page.getByRole("button", { name: "Pausar" }).click();
		await page.getByRole("radio", { name: "×16" }).check({ force: true });
		await page.getByRole("button", { name: "Reanudar" }).click();
		await expect(
			page.getByRole("list", { name: "Eventos" }).getByRole("listitem").first(),
		).toBeVisible();
		await page.getByRole("button", { name: "Saltar al final" }).click();
		await expect(page.getByRole("timer")).toBeInViewport();
		// #2227: expand the finished log at minimum width and inspect a lane.
		const earlier = page.getByRole("button", {
			name: "Mostrar eventos anteriores",
		});
		while (await earlier.isVisible()) await earlier.click();
		const log = page.getByRole("list", { name: "Eventos" });
		const lane = log.locator("[data-lane]").first();
		await expect(lane.locator("b").first()).toBeVisible();
		await expect(
			log.locator('[data-play-icon="plates"]').first(),
		).toBeVisible();
		await expectRightColumnFits(page);
		// The log scrolls under a resting pointer, which would close the tooltip.
		await page.mouse.move(0, 0);
		await page.keyboard.press("Tab");
		await lane.focus();
		await expect(page.getByRole("tooltip")).toContainText(
			(await lane.locator("b").first().innerText()).trim(),
		);
		await page.keyboard.press("Escape");
		// Neither the window nor the main area scrolls at the minimum size.
		const overflow = await page.evaluate(() => {
			const main = document.querySelector("main");
			return {
				page: document.documentElement.scrollHeight - innerHeight,
				main: main ? main.scrollHeight - main.clientHeight : 0,
			};
		});
		expect(overflow.page).toBeLessThanOrEqual(0);
		expect(overflow.main).toBeLessThanOrEqual(0);
		await expectTeamPanelsInView(page);
		// #1013: without the minimap the map draws its own ground, and both
		// pit timers show on it (the E2E cache has no minimap).
		await expect(page.locator("[data-rift-map] [data-ground]")).toBeVisible();
		for (const pit of ["Foso del barón", "Foso del dragón"])
			await expect(
				page
					.locator("[data-rift-map]")
					.getByRole("region", { name: pit, exact: true }),
			).toBeInViewport({ ratio: 1 });
		await expect(
			page.getByRole("button", { name: "Ver resultado" }),
		).toBeInViewport({ ratio: 1 });
		// The face-to-face panel takes the map's place without growing the page.
		const height = () =>
			page.evaluate(() => document.documentElement.scrollHeight);
		const before = await height();
		await page
			.getByRole("radio", { name: "Cara a cara" })
			.check({ force: true });
		const faceToFace = page.getByRole("table", { name: "Cara a cara" });
		await expect(faceToFace).toBeInViewport({ ratio: 1 });
		await expect(faceToFace.getByRole("row")).toHaveCount(7);
		await expect(
			faceToFace.getByRole("group", { name: "Objetos", exact: true }),
		).toHaveCount(10);
		await expect(
			faceToFace.getByRole("columnheader", { name: "Nivel del campeón" }),
		).toHaveCount(2);
		await page.evaluate(() => document.fonts.ready.then(() => undefined));
		const handles = await faceToFace
			.locator("[data-part=name] > span:first-child")
			.evaluateAll((names) => {
				const canvas = document.createElement("canvas").getContext("2d");
				if (!canvas) throw new Error("Missing canvas context");
				return names.map((name) => {
					const handle = name.textContent ?? "";
					const prefix = [...handle].slice(0, 9).join("");
					const style = getComputedStyle(name);
					canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
					const minimum = canvas.measureText(
						prefix + (prefix === handle ? "" : "…"),
					).width;
					return {
						handle,
						// Content box only: the block's padding holds no text (#1202).
						available: (() => {
							const block = name.parentElement ?? name;
							const pad = getComputedStyle(block);
							return (
								block.getBoundingClientRect().width -
								Number.parseFloat(pad.paddingLeft) -
								Number.parseFloat(pad.paddingRight)
							);
						})(),
						minimum,
					};
				});
			});
		expect(handles).toHaveLength(10);
		for (const { handle, available, minimum } of handles)
			expect(
				available + 1,
				`Visible prefix of ${handle} at 1280px`,
			).toBeGreaterThanOrEqual(minimum);
		await page.mouse.move(0, 0);
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1366, height: 768 },
			{ width: 1920, height: 1080 },
		]) {
			await page.setViewportSize(size);
			await expect(faceToFace).toBeInViewport({ ratio: 1 });
			await expectColumnsAligned(page);
			await expectNameRoom(page);
			await expectSpellTextAndChampionClear(page);
			await expectPhotoVisible(page);
			await expectPhotoMatchesSpells(page);
			await expectRightColumnFits(page);
			if (size.width !== 1366)
				await page.screenshot({
					path: testInfo.outputPath(
						`face-to-face-${size.width}x${size.height}.png`,
					),
				});
		}
		await page.setViewportSize({ width: 1280, height: 720 });
		// #450: each stat header (icon and label) keeps clear of its neighbours.
		const headerGaps = await faceToFace.evaluate((table) => {
			const boxes = [...table.querySelectorAll("thead th[scope=col]")]
				.map((th) => th.firstElementChild)
				.filter((label) => label?.querySelector("svg"))
				.map((label) => (label as Element).getBoundingClientRect());
			return boxes.slice(1).map((box, i) => box.left - (boxes[i]?.right ?? 0));
		});
		expect(headerGaps).toHaveLength(5);
		for (const gap of headerGaps) expect(gap).toBeGreaterThanOrEqual(12);
		// #433: a long handle is cut, and the pictures and the name block keep
		// their place in every row.
		await faceToFace
			.locator("[data-lane-player] [data-part=name] > span")
			.first()
			.evaluate((handle) => {
				handle.textContent = "Averyveryveryverylonghandlethatneverends";
			});
		const layout = await faceToFace.evaluate((table) =>
			["blue", "red"].flatMap((side) =>
				["photo", "champion", "name"].map((part) => {
					const boxes = [
						...table.querySelectorAll(
							`[data-side=${side}] [data-part=${part}]`,
						),
					].map((element) => element.getBoundingClientRect());
					return boxes.map((box) =>
						Math.round(part === "name" ? box.left + box.width / 2 : box.left),
					);
				}),
			),
		);
		for (const xs of layout) {
			expect(xs).toHaveLength(5);
			expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(1);
		}
		const cut = await faceToFace
			.locator("[data-lane-player] [data-part=name] > span")
			.first()
			.evaluate((handle) => handle.scrollWidth > handle.clientWidth);
		expect(cut).toBe(true);
		expect(await height()).toBe(before);
		await expect(page.getByRole("figure")).toBeInViewport({ ratio: 1 });
		await expectBigFaceToFace(page);
		await page.setViewportSize({ width: 1366, height: 768 });
		await expect(faceToFace).toBeInViewport({ ratio: 1 });
		await expectBigFaceToFace(page);
		await page.getByRole("radio", { name: "Mapa" }).check({ force: true });
		await expectTeamPanelsInView(page);
		for (const team of ["Forge", "Shoal"]) {
			const panel = page.getByRole("region", {
				name: `Estructuras y objetivos de ${team}`,
			});
			// #876: the objectives share out the column, down to its bottom.
			const unused = await panel.evaluate((section) => {
				const objectives = section.lastElementChild;
				if (!objectives) throw new Error("Missing objectives");
				return (
					section.getBoundingClientRect().bottom -
					objectives.getBoundingClientRect().bottom -
					Number.parseFloat(getComputedStyle(section).paddingBottom)
				);
			});
			expect(Math.abs(unused)).toBeLessThanOrEqual(1);
			const top = page
				.getByRole("group", { name: `Estructuras de ${team}` })
				.getByRole("group", { name: "Top" });
			await expect(top.getByRole("img")).toHaveCount(4);
		}
		await page.getByRole("button", { name: "Ver resultado" }).click();
		await expect(
			page.getByRole("heading", { level: 1, name: "Resultado" }),
		).toBeVisible();
		// #510, #1079: the full stats table, in its dialog, has the vision column and fits whole.
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1366, height: 768 },
		]) {
			await page.setViewportSize(size);
			await page
				.getByRole("button", { name: "Todas las estadísticas" })
				.click();
			const stats = page.getByRole("table", {
				name: "Estadísticas del mapa 1",
			});
			await expect(
				stats.getByRole("columnheader", { name: "Visión" }).first(),
			).toBeVisible();
			await expect(
				stats.getByRole("columnheader", { name: "Nivel y objetos" }),
			).toHaveCount(2);
			await expect(
				stats.getByRole("group", { name: "Objetos", exact: true }),
			).toHaveCount(10);
			await expect(stats).toBeInViewport({ ratio: 1 });
			expect(
				await stats.evaluate((table) => {
					const box = table.parentElement;
					return box ? box.scrollWidth - box.clientWidth : 0;
				}),
			).toBeLessThanOrEqual(0);
			if (size.width === 1280) {
				await page.getByRole("button", { name: "Cerrar" }).click();
				continue;
			}
			// #1202 review: a click outside closes it too and focus goes back.
			await page.mouse.click(4, size.height - 4);
			await expect(stats).toHaveCount(0);
			await expect(
				page.getByRole("button", { name: "Todas las estadísticas" }),
			).toBeFocused();
		}
	} finally {
		await app.close();
	}
});

test("#531: a dead player is greyed with a countdown in the face to face until he respawns", async ({
	playwright,
}, testInfo) => {
	// Waits up to 120 s for a death and 30 s for the respawn.
	test.setTimeout(180_000);
	const app = await launchApp(
		{ playwright },
		{
			profileDir: testInfo.outputPath("profile"),
			systemLocale: "es-ES",
			env: { RIFT_E2E_CORE: "1" },
		},
	);
	try {
		const page = await app.firstWindow();
		await page.setViewportSize({ width: 1280, height: 720 });
		await page
			.getByRole("button", { name: "Draft rápido", exact: true })
			.click();
		await app.evaluate(prepareDraft);
		await page.getByRole("button", { name: "Empezar serie" }).click();
		await page.getByRole("button", { name: "Jugar", exact: true }).click();
		await expect(page.getByRole("timer")).toBeVisible();
		await page
			.getByRole("radio", { name: "Cara a cara" })
			.check({ force: true });
		const faceToFace = page.getByRole("table", { name: "Cara a cara" });
		const dead = await pauseOnDeath(page, faceToFace);
		const handle = await dead
			.locator("[data-part=name] > span")
			.first()
			.textContent();
		expect(handle).toBeTruthy();
		await expect(dead.locator("[data-respawn]")).toHaveText(/^\d+$/);
		await expect(
			dead.getByText(/^muerto, reaparece en \d+ segundos?$/),
		).toBeAttached();
		// Greyed: the dimmed photo is grey and faded, the countdown is not.
		const paint = await dead.evaluate((cell) => {
			const style = (selector: string) => {
				const el = cell.querySelector(selector);
				return el ? getComputedStyle(el) : undefined;
			};
			return {
				photo: style("[data-part=photo] [data-dim]")?.filter,
				opacity: Number(style("[data-part=photo] [data-dim]")?.opacity),
				countdown: Number(style("[data-respawn]")?.opacity),
			};
		});
		expect(paint.photo).toContain("grayscale");
		expect(paint.opacity).toBeLessThan(1);
		expect(paint.countdown).toBe(1);
		// Nothing moves or overflows with a dead player, at any size.
		await page.mouse.move(0, 0);
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1366, height: 768 },
			{ width: 1920, height: 1080 },
		]) {
			await page.setViewportSize(size);
			await expect(faceToFace).toBeInViewport({ ratio: 1 });
			const spread = await faceToFace.evaluate((table) =>
				["blue", "red"].flatMap((side) =>
					["photo", "champion", "spells", "name"].map((part) => {
						const xs = [
							...table.querySelectorAll(
								`[data-side=${side}] [data-part=${part}]`,
							),
						].map((el) => el.getBoundingClientRect().left);
						return Math.max(...xs) - Math.min(...xs);
					}),
				),
			);
			for (const xs of spread) expect(xs).toBeLessThanOrEqual(1);
			// On both sides the champion badge paints over the photo, not behind it.
			const hidden = await faceToFace.evaluate((table) =>
				[...table.querySelectorAll<HTMLElement>("[data-part=champion]")]
					.filter((badge) => {
						// The middle of the area the badge shares with the photo.
						const box = badge.getBoundingClientRect();
						const photo = badge
							.closest("[data-lane-player]")
							?.querySelector("[data-part=photo] [data-dim]")
							?.getBoundingClientRect();
						if (!photo) return true;
						const left = Math.max(box.left, photo.left);
						const right = Math.min(box.right, photo.right);
						const top = Math.max(box.top, photo.top);
						const bottom = Math.min(box.bottom, photo.bottom);
						const hit = document.elementFromPoint(
							(left + right) / 2,
							(top + bottom) / 2,
						);
						return !(hit && badge.contains(hit));
					})
					.map((badge) => badge.closest("td")?.dataset.side),
			);
			expect(hidden).toEqual([]);
			await page.screenshot({
				path: testInfo.outputPath(`531-dead-${size.width}x${size.height}.png`),
			});
			await expectColumnsAligned(page);
			await expectNameRoom(page);
			await expectSpellTextAndChampionClear(page);
			await expectPhotoVisible(page);
			await expectPhotoMatchesSpells(page);
			await expectRightColumnFits(page);
		}
		// He comes back when the clock reaches his respawn.
		await page.getByRole("button", { name: "Reanudar" }).click();
		const same = faceToFace
			.locator("[data-lane-player]")
			.filter({ hasText: handle ?? "" });
		await expect(same).toHaveCount(1);
		await expect(same).not.toHaveAttribute("data-dead", /.*/, {
			timeout: 30_000,
		});
		await expect(same.locator("[data-respawn]")).toHaveCount(0);
	} finally {
		await app.close();
	}
});

test("#374: each player's two spells in the face to face, dimmed with a countdown while on cooldown", async ({
	playwright,
}, testInfo) => {
	// Waits up to 120 s for a spell to be spent.
	test.setTimeout(180_000);
	const app = await launchApp(
		{ playwright },
		{
			profileDir: testInfo.outputPath("profile"),
			systemLocale: "es-ES",
			env: { RIFT_E2E_CORE: "1" },
		},
	);
	try {
		const page = await app.firstWindow();
		await page.setViewportSize({ width: 1280, height: 720 });
		await page
			.getByRole("button", { name: "Draft rápido", exact: true })
			.click();
		await app.evaluate(prepareDraft);
		await page.getByRole("button", { name: "Empezar serie" }).click();
		await page.getByRole("button", { name: "Jugar", exact: true }).click();
		await expect(page.getByRole("timer")).toBeVisible();
		await page
			.getByRole("radio", { name: "Cara a cara" })
			.check({ force: true });
		const faceToFace = page.getByRole("table", { name: "Cara a cara" });
		// Two spells per player from the first second, all ready.
		await expect(faceToFace.locator("[data-spell]")).toHaveCount(20);
		await expect(
			faceToFace.getByRole("img", { name: "Flash listo" }).first(),
		).toBeAttached();
		await page.getByRole("radio", { name: "×4" }).check({ force: true });
		const cooling = faceToFace.locator("[data-spell]:has([data-cooldown])");
		await expect(cooling.first()).toBeVisible({ timeout: 120_000 });
		await page.getByRole("button", { name: "Pausar" }).click();
		// The order of the spells never changes: one index follows one spell.
		const index = await faceToFace
			.locator("[data-spell]")
			.evaluateAll((els) =>
				els.findIndex((el) => el.querySelector("[data-cooldown]")),
			);
		const spell = faceToFace.locator("[data-spell]").nth(index);
		await expect(spell).toHaveAttribute(
			"aria-label",
			/^.+ en recarga, (\d+ minutos?( \d+ segundos?)?|\d+ segundos?)$/,
		);
		// The time left in m:ss over the icon; a ready spell has none.
		const left = async () => {
			const shown = await spell.locator("[data-cooldown]").allTextContents();
			const [minutes = 0, seconds = 0] = (shown[0] ?? "0:00")
				.split(":")
				.map(Number);
			return minutes * 60 + seconds;
		};
		await expect(spell.locator("[data-cooldown]")).toHaveText(/^\d+:[0-5]\d$/);
		const before = await left();
		const paint = await spell.evaluate((el) => {
			const style = (selector: string) => {
				const found = el.querySelector(selector);
				return found ? getComputedStyle(found) : undefined;
			};
			return {
				filter: style("[data-dim]")?.filter,
				opacity: Number(style("[data-dim]")?.opacity),
				countdown: Number(style("[data-cooldown]")?.opacity),
			};
		});
		// Grey but solid, like a dead player's champion badge (#1202 review).
		expect(paint.filter).toContain("grayscale");
		expect(paint.opacity).toBe(1);
		expect(paint.countdown).toBe(1);
		// The countdown follows the playback, second by second.
		await page.getByRole("button", { name: "Reanudar" }).click();
		await expect.poll(left, { timeout: 10_000 }).toBeLessThan(before);
		await page.getByRole("button", { name: "Pausar" }).click();
		// Nothing moves or overflows, at either size.
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1366, height: 768 },
		]) {
			await page.setViewportSize(size);
			await expect(faceToFace).toBeInViewport({ ratio: 1 });
			const layout = await faceToFace.evaluate((table) => ({
				spread: ["blue", "red"].flatMap((side) =>
					["photo", "champion", "spells", "name"].map((part) => {
						const xs = [
							...table.querySelectorAll(
								`[data-side=${side}] [data-part=${part}]`,
							),
						].map((el) => el.getBoundingClientRect().left);
						return Math.max(...xs) - Math.min(...xs);
					}),
				),
				// Both icons inside their row, never past it.
				overflow: [...table.querySelectorAll("tbody tr")].some((row) => {
					const box = row.getBoundingClientRect();
					return [...row.querySelectorAll("[data-spell]")].some((el) => {
						const icon = el.getBoundingClientRect();
						return icon.top < box.top || icon.bottom > box.bottom;
					});
				}),
				scroll: document.documentElement.scrollHeight - innerHeight,
			}));
			for (const xs of layout.spread) expect(xs).toBeLessThanOrEqual(1);
			expect(layout.overflow).toBe(false);
			expect(layout.scroll).toBeLessThanOrEqual(0);
		}
		// #1202 review: an ultimate on cooldown greys the same way, solid.
		await page.getByRole("radio", { name: "×16" }).check({ force: true });
		await page.getByRole("button", { name: "Reanudar" }).click();
		const ult = faceToFace.locator("[data-ult][data-ready-in]").first();
		await expect(ult).toBeAttached({ timeout: 60_000 });
		const ultPaint = await ult.evaluate((slot) => {
			const dim = slot.querySelector("[data-dim]");
			const style = dim ? getComputedStyle(dim) : undefined;
			return { filter: style?.filter, opacity: Number(style?.opacity) };
		});
		expect(ultPaint.filter).toContain("grayscale");
		expect(ultPaint.opacity).toBe(1);
	} finally {
		await app.close();
	}
});
