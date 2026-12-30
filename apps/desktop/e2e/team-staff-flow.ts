import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Locator, Page, PlaywrightWorkerArgs } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expect, launchApp } from "./fixtures";
import { installTestCache } from "./test-cache";

// The staff of a team (#1935) in a career with the real content. No real team
// covers every post, so the saved copy of the content gets people of others.

type Person = {
	id: string;
	name: string;
	team: string;
	knownRole: { role: string; position?: string };
};

// The longest names go first: to the places with the least room for them.
const FULL = [
	{ role: "headCoach" },
	...["top", "jungle", "mid", "bot", "support"].map((position) => ({
		role: "positionalCoach",
		position,
	})),
	{ role: "assistantCoach" },
	{ role: "analyst" },
	{ role: "analyst" },
	{ role: "analyst" },
	{ role: "psychologist" },
	// Nobody is known for the sporting director's: the saved posts say who has it.
	{ role: "psychologist" },
];

type Teams = {
	/** Gets its twelve posts covered with people of other teams. */
	full: string;
	/** Gets nobody. */
	none: string;
	/** Gets twenty people more, most of them without a post. */
	crowd?: string;
	/** Their real staff stays. */
	keep: readonly string[];
};

/** Everyone in the post of their place in `FULL`; the last one, the director. */
function postsOf(people: readonly Person[]) {
	const [headCoach, top, jungle, mid, bot, support, assistantCoach, ...rest] =
		people.map(({ id }) => id);
	const [first, second, third, psychologist, sportingDirector] = rest;
	return {
		headCoach,
		assistantCoach,
		analysts: [first, second, third],
		positionalCoaches: { top, jungle, mid, bot, support },
		psychologist,
		sportingDirector,
	};
}

function editStaff(file: string, { full, none, crowd, keep }: Teams) {
	const db = new DatabaseSync(file);
	try {
		const content = JSON.parse(
			String(db.prepare("SELECT json FROM content").get()?.json),
		);
		const staff: Person[] = content.match.staff;
		const others = staff.filter(
			({ team }) => ![full, none, ...keep].includes(team),
		);
		others.sort((a, b) => b.name.length - a.name.length);
		const longest = others.slice(0, FULL.length);
		if (crowd)
			for (const person of others.slice(FULL.length, FULL.length + 20))
				person.team = crowd;
		content.match.staff = staff
			.filter(({ team }) => team !== full && team !== none)
			.filter((person) => !longest.includes(person))
			.concat(
				longest.map((person, i) => ({
					...person,
					team: full,
					knownRole: FULL[i] as Person["knownRole"],
				})),
			);
		db.prepare("UPDATE content SET json = ?").run(JSON.stringify(content));
		// Without contracts, opening the career signs everyone where they are now.
		db.exec("UPDATE state SET state = json_remove(state, '$.contracts')");
		db.prepare("UPDATE state SET state = json_patch(state, json(?))").run(
			JSON.stringify({ staffPositions: { [full]: postsOf(longest) } }),
		);
	} finally {
		db.close();
	}
}

type Launch = {
	profileDir: string;
	systemLocale: string;
	/** The user's club; Gen.G by default. */
	team?: string;
	beforeLaunch?: (() => Promise<void>) | undefined;
	/** The one money shows in: the app reads it once, before any figure. */
	currency?: "usd" | "eur" | undefined;
};

/** Opens a career with the real content, its closed file edited. */
export async function editedCareer(
	playwright: PlaywrightWorkerArgs["playwright"],
	{ profileDir, systemLocale, team = "Gen.G", beforeLaunch, currency }: Launch,
	edit: (file: string) => void,
) {
	await installTestCache(profileDir);
	await beforeLaunch?.();
	const app = await launchApp(
		{ playwright },
		{
			profileDir,
			systemLocale,
			env: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
		},
	);
	let id: unknown;
	try {
		await app.firstWindow();
		const game = await careerSession(app);
		const created = await game.send("career.create", {
			team,
			content: "real",
			seed: 5,
			name: "Staff",
			ironman: false,
		});
		id = created.find(({ type }) => type === "career.created")?.id;
	} finally {
		await app.close();
	}
	edit(join(profileDir, "careers", `${id}.sqlite`));
	return openSaved(playwright, { profileDir, systemLocale, currency });
}

/** Opens the app on the last career of the profile, at its home. */
export async function openSaved(
	playwright: PlaywrightWorkerArgs["playwright"],
	{
		profileDir,
		systemLocale,
		currency,
	}: Pick<Launch, "profileDir" | "systemLocale"> & {
		currency: string | undefined;
	},
) {
	const app = await launchApp(
		{ playwright },
		{
			profileDir,
			systemLocale,
			env: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
		},
	);
	const page = await app.firstWindow();
	await page.setViewportSize({ width: 1280, height: 720 });
	const spanish = systemLocale === "es-ES";
	const next = spanish ? "Continuar" : "Continue";
	if (currency) {
		await page.evaluate(
			(chosen) => localStorage.setItem("riftlegends.currency", chosen),
			currency,
		);
		await page.reload();
	}
	// The startup screen, with the images ready.
	await page.getByRole("button", { name: next, exact: true }).click();
	await enterCareer(app, () =>
		page
			.getByRole("region", { name: spanish ? "Carrera" : "Career" })
			.getByRole("button", { name: next })
			.click(),
	);
	await expect(
		page.getByRole("heading", { level: 1, name: spanish ? "Inicio" : "Home" }),
	).toBeFocused();
	return { app, page };
}

/** Opens a career whose team `full` has every post covered and `none` has no staff. */
export const careerWithStaff = (
	playwright: PlaywrightWorkerArgs["playwright"],
	{ profileDir, systemLocale, beforeLaunch, ...teams }: Teams & Launch,
) =>
	editedCareer(playwright, { profileDir, systemLocale, beforeLaunch }, (file) =>
		editStaff(file, teams),
	);

/** From any screen of the career, the Staff view of a team of the ranking. */
export async function openTeamStaff(page: Page, team: string) {
	await page.getByRole("button", { name: "Ranking", exact: true }).click();
	const table = page.getByRole("table");
	const row = table.locator(`tr[data-row-id="${team}"]`);
	await table.hover();
	// The table is virtualised: the row exists once it is near.
	await expect
		.poll(async () => {
			if (await row.count()) return true;
			await page.mouse.wheel(0, 300);
			return false;
		})
		.toBe(true);
	await row.click();
	await page.getByRole("radio", { name: "Staff" }).check({ force: true });
	// It comes with its own query, and takes height from the staff.
	await expect(
		page.getByRole("region", { name: "Manager", exact: true }),
	).toBeVisible();
}

/** What scrolls, spills out of its card or reads cut in `root`. */
export const misfits = (root: Locator) =>
	root.evaluate((element) =>
		[element, ...element.querySelectorAll("*")]
			.filter((el) => {
				const { overflowX, overflowY } = getComputedStyle(el);
				const box =
					el.matches("button") || /auto|scroll/.test(overflowX + overflowY);
				return (
					((box || el.matches(".truncate")) &&
						el.scrollWidth > el.clientWidth + 1) ||
					(box && el.scrollHeight > el.clientHeight + 1)
				);
			})
			.map((el) => el.textContent),
	);

/** How far the window itself scrolls: only what is inside may. */
export const windowScroll = (page: Page) =>
	page.evaluate(
		() =>
			document.documentElement.scrollHeight -
			document.documentElement.clientHeight,
	);

/**
 * Presses `next` until `series`, the dialog of the club's next series, opens,
 * past the days of the market. Its stops need `closeMarketStops`.
 */
export async function advanceToSeries(
	page: Page,
	next: Locator,
	series: Locator,
) {
	const date = page.getByRole("complementary").locator("time");
	while (!(await series.isVisible())) {
		const last = await date.getAttribute("datetime");
		await next.click();
		// The market can stop on the day of the series, which then opens on it.
		await expect
			.poll(
				async () =>
					(await series.isVisible()) ||
					(await date.getAttribute("datetime")) !== last,
				{ timeout: 60_000 },
			)
			.toBe(true);
		// The date moves before the press is over, and the series opens with it.
		await expect(next).toHaveAttribute("aria-disabled", "false");
	}
}
