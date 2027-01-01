import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import {
	LIBRARIES,
	LIBRARY_GROUPS,
	riotNotice,
	SOURCES,
} from "../src/renderer/credits/credits-data";
import { COMMONS_PHOTOS } from "../src/renderer/credits/photo-credits";
import { createAppRouter } from "../src/renderer/router";
import { MUSIC_TRACKS } from "../src/renderer/sound/music-tracks";
import { CREDIT_LINK_HOSTS } from "../src/shared/external-links";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const json = (path: string) => JSON.parse(read(path));

beforeEach(() => {
	localStorage.clear();
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(cleanup);

async function renderAt(path: string, locale = "en-US") {
	await renderInLocale(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={createAppRouter(path)} />
		</AssetsProvider>,
		locale,
	);
	await screen.findByRole("heading", { level: 1 });
	return userEvent.setup();
}

describe("credits view", () => {
	test("opens from the Credits tab of Settings", async () => {
		const user = await renderAt("/ajustes");
		await user.click(screen.getByRole("tab", { name: "Credits" }));
		expect(
			within(screen.getByRole("tabpanel")).getByRole("region", {
				name: "Data sources",
			}),
		).toBeTruthy();
	});

	test("shows one card per data source with its use, badge and link", async () => {
		await renderAt("/ajustes?tab=credits");
		const sources = screen.getByRole("region", { name: "Data sources" });
		const cards = within(sources).getAllByRole("article");
		expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
			"Leaguepedia",
			"CommunityDragon",
			"lolesports.com",
			"Kenney",
		]);
		const [leaguepedia, communityDragon, lolesports, kenney] = cards as [
			HTMLElement,
			HTMLElement,
			HTMLElement,
			HTMLElement,
		];
		expect(
			within(kenney)
				.getByRole("link", { name: "CC0 1.0" })
				.getAttribute("href"),
		).toBe("https://creativecommons.org/publicdomain/zero/1.0/");
		expect(
			within(kenney)
				.getByRole("link", { name: "Open the Kenney site" })
				.getAttribute("href"),
		).toBe("https://kenney.nl/assets/cursor-pack");
		expect(
			within(leaguepedia)
				.getByRole("link", { name: "Open the Leaguepedia site" })
				.getAttribute("href"),
		).toBe("https://lol.fandom.com/wiki/Leaguepedia");
		expect(
			within(leaguepedia)
				.getByRole("link", { name: "CC BY-SA 3.0" })
				.getAttribute("href"),
		).toBe("https://creativecommons.org/licenses/by-sa/3.0/");
		// Aggregates from Riot match timelines hosted by Leaguepedia (#527).
		expect(within(leaguepedia).getByText(/match timelines/i)).toBeTruthy();
		expect(within(communityDragon).getByText("Local cache")).toBeTruthy();
		expect(within(lolesports).getByText("Public API")).toBeTruthy();
		for (const card of cards) {
			expect(card.querySelector("svg")).toBeTruthy();
		}
	});

	test("underlines nothing", async () => {
		await renderAt("/ajustes?tab=credits");
		const view = screen.getByRole("heading", { level: 1 }).closest("main");
		const elements = [...(view ?? document.body).querySelectorAll("*")];
		expect(elements.length).toBeGreaterThan(20);
		for (const element of elements) {
			expect(element.getAttribute("class") ?? "").not.toMatch(
				/(^|\s|:)underline(\s|$)/,
			);
			expect(getComputedStyle(element).textDecorationLine).not.toContain(
				"underline",
			);
		}
	});

	test("shows the Riot Games notice from NOTICE.md", async () => {
		await renderAt("/ajustes?tab=credits");
		const legal = screen.getByRole("region", { name: "Legal notice" });
		expect(legal.textContent).toContain(riotNotice);
		expect(riotNotice).toMatch(/^Rift Legends isn't endorsed by Riot Games/);
		expect(read("NOTICE.md")).toContain(riotNotice);
	});

	test("opens links in a new window so the app never navigates", async () => {
		await renderAt("/ajustes?tab=credits");
		for (const link of screen.getAllByRole("link", {
			name: (_, el) => el.getAttribute("href")?.startsWith("https:") ?? false,
		})) {
			expect(link.getAttribute("target")).toBe("_blank");
			expect(link.getAttribute("rel")).toContain("noreferrer");
		}
	});

	test("lists every open-source library once, grouped by area", async () => {
		await renderAt("/ajustes?tab=credits");
		const region = screen.getByRole("region", {
			name: "Open-source libraries",
		});
		const groups = within(region).getAllByRole("list");
		expect(groups.map((list) => list.getAttribute("aria-label"))).toEqual([
			"Interface",
			"Data and state",
			"Engine and desktop",
			"Fonts",
		]);
		const names = groups.flatMap((list) =>
			within(list)
				.getAllByRole("link")
				.map((link) => link.firstChild?.textContent?.trim()),
		);
		expect(names.sort()).toEqual(LIBRARIES.map((l) => l.name).sort());
		expect(
			within(region).getByRole("link", { name: "react MIT" }),
		).toBeTruthy();
	});

	test("is available in Spanish", async () => {
		await renderAt("/ajustes?tab=credits", "es-ES");
		expect(
			screen
				.getByRole("tab", { name: "Créditos" })
				.getAttribute("aria-selected"),
		).toBe("true");
		expect(
			screen.getByRole("region", { name: "Fuentes de datos" }),
		).toBeTruthy();
	});
});

describe("credits data", () => {
	const workspaces = [
		"apps/desktop",
		"packages/contracts",
		"packages/core",
		"packages/i18n",
		"packages/persistence",
		"packages/ui-kit",
	];
	// Bundled in the installer although it is a devDependency of the app.
	const shipped = ["electron"];

	test("lists every runtime dependency and nothing else", () => {
		const runtime = new Set(shipped);
		for (const workspace of workspaces) {
			for (const name of Object.keys(
				json(`${workspace}/package.json`).dependencies ?? {},
			)) {
				if (!name.startsWith("@rift-legends/")) runtime.add(name);
			}
		}
		expect(LIBRARIES.map((library) => library.name).sort()).toEqual(
			[...runtime].sort(),
		);
	});

	test("declares the licence the installed package declares", () => {
		for (const { name, licence } of LIBRARIES) {
			const dir = workspaces.find((workspace) =>
				existsSync(join(root, workspace, "node_modules", name)),
			);
			const installed = json(`${dir}/node_modules/${name}/package.json`);
			expect([installed.license, name]).toEqual([licence, name]);
		}
	});

	test("the groups cover every library exactly once", () => {
		const grouped = LIBRARY_GROUPS.flatMap((group) =>
			LIBRARIES.filter((library) => library.group === group).map(
				(library) => library.name,
			),
		);
		expect(grouped.sort()).toEqual(LIBRARIES.map((l) => l.name).sort());
		for (const group of LIBRARY_GROUPS) {
			expect(LIBRARIES.some((library) => library.group === group)).toBe(true);
		}
	});

	test("every link is on a host the main process opens", () => {
		const urls = [
			...SOURCES.flatMap((s) => [s.url, s.licenceUrl]),
			...MUSIC_TRACKS.flatMap((track) => [track.url, track.licenceUrl]),
			...LIBRARIES.map((library) => library.url),
		].filter((url): url is string => url !== undefined);
		for (const url of urls) {
			expect(CREDIT_LINK_HOSTS).toContain(new URL(url).host);
		}
	});
});

describe("music credits (#835)", () => {
	const licences: Record<string, string> = {
		"CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
		"CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
	};
	const musicDir = "apps/desktop/src/renderer/public/music";

	test("credits every track with its title, author, licence and page", async () => {
		await renderAt("/ajustes?tab=credits");
		const region = screen.getByRole("region", { name: "Music" });
		const items = within(region).getAllByRole("listitem");
		expect(items).toHaveLength(MUSIC_TRACKS.length);
		MUSIC_TRACKS.forEach((track, index) => {
			const item = items[index] as HTMLElement;
			expect(item.textContent).toContain(track.title);
			expect(item.textContent).toContain(track.author);
			expect(
				within(item)
					.getByRole("link", { name: `${track.title}, by ${track.author}` })
					.getAttribute("href"),
			).toBe(track.url);
			expect(
				within(item)
					.getByRole("link", { name: track.licence })
					.getAttribute("href"),
			).toBe(track.licenceUrl);
		});
	});

	test("credits the music in Spanish too", async () => {
		await renderAt("/ajustes?tab=credits", "es-ES");
		const region = screen.getByRole("region", { name: "Música" });
		const [first] = MUSIC_TRACKS;
		expect(
			within(region).getByRole("link", {
				name: `${first.title}, de ${first.author}`,
			}),
		).toBeTruthy();
	});

	test("ships only CC0 or CC BY music, each from its OpenGameArt page", () => {
		for (const track of MUSIC_TRACKS) {
			expect(licences[track.licence]).toBe(track.licenceUrl);
			expect(track.url).toMatch(/^https:\/\/opengameart\.org\/content\//);
		}
	});

	test("every bundled music file is a credited track, and every track is bundled", () => {
		const files = readdirSync(join(root, musicDir)).filter((file) =>
			file.endsWith(".ogg"),
		);
		expect(files.sort()).toEqual(MUSIC_TRACKS.map((t) => t.file).sort());
	});

	test("NOTICE.md and the bundled licence file cite every track", () => {
		const notice = read("NOTICE.md");
		const licence = read(`${musicDir}/License.txt`);
		for (const track of MUSIC_TRACKS) {
			for (const text of [notice, licence]) {
				expect(text).toContain(track.title);
				expect(text).toContain(track.author);
				expect(text).toContain(track.licence);
				expect(text).toContain(track.url);
			}
		}
	});
});

describe("photo credits (#2220)", () => {
	test("credits every photo of Wikimedia Commons with its author, licence and page", async () => {
		await renderAt("/ajustes?tab=credits");
		const region = screen.getByRole("region", { name: "Player photos" });
		const items = within(region).getAllByRole("listitem");
		expect(items).toHaveLength(COMMONS_PHOTOS.length);
		COMMONS_PHOTOS.forEach(({ name, credit }, index) => {
			const item = items[index] as HTMLElement;
			expect(
				within(item)
					.getByRole("link", { name: `${name}, by ${credit.author}` })
					.getAttribute("href"),
			).toBe(credit.page);
			expect(
				within(item)
					.getByRole("link", { name: credit.licence })
					.getAttribute("href"),
			).toBe(credit.licenceUrl);
		});
	});

	test("their links are on a host the main process opens", () => {
		for (const { credit } of COMMONS_PHOTOS)
			for (const url of [credit.page, credit.licenceUrl])
				expect(CREDIT_LINK_HOSTS).toContain(new URL(url).host);
	});
});
