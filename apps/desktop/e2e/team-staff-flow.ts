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
	name: string;
	team: string;
	knownRole: { role: string; position?: string };
};

const FULL = [
	{ role: "headCoach" },
	{ role: "assistantCoach" },
	{ role: "analyst" },
	{ role: "analyst" },
	{ role: "analyst" },
	...["top", "jungle", "mid", "bot", "support"].map((position) => ({
		role: "positionalCoach",
		position,
	})),
	{ role: "psychologist" },
];

type Teams = {
	/** Gets its eleven posts covered with people of other teams. */
	full: string;
	/** Gets nobody. */
	none: string;
	/** Their real staff stays. */
	keep: readonly string[];
};

function editStaff(file: string, { full, none, keep }: Teams) {
	const db = new DatabaseSync(file);
	try {
		const content = JSON.parse(
			String(db.prepare("SELECT json FROM content").get()?.json),
		);
		const staff: Person[] = content.match.staff;
		const others = staff.filter(
			({ team }) => ![full, none, ...keep].includes(team),
		);
		const longest = others
			.sort((a, b) => b.name.length - a.name.length)
			.slice(0, FULL.length);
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
	} finally {
		db.close();
	}
}

/** Opens a career whose team `full` has every post covered and `none` has no staff. */
export async function careerWithStaff(
	playwright: PlaywrightWorkerArgs["playwright"],
	{
		profileDir,
		systemLocale,
		beforeLaunch,
		...teams
	}: Teams & {
		profileDir: string;
		systemLocale: string;
		beforeLaunch?: () => Promise<void>;
	},
) {
	await installTestCache(profileDir);
	await beforeLaunch?.();
	const launch = () =>
		launchApp(
			{ playwright },
			{
				profileDir,
				systemLocale,
				env: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
			},
		);
	let app = await launch();
	let id: unknown;
	try {
		await app.firstWindow();
		const game = await careerSession(app);
		const created = await game.send("career.create", {
			team: "Gen.G",
			content: "real",
			seed: 5,
			name: "Staff",
			ironman: false,
		});
		id = created.find(({ type }) => type === "career.created")?.id;
	} finally {
		await app.close();
	}
	editStaff(join(profileDir, "careers", `${id}.sqlite`), teams);
	app = await launch();
	const page = await app.firstWindow();
	await page.setViewportSize({ width: 1280, height: 720 });
	const spanish = systemLocale === "es-ES";
	const next = spanish ? "Continuar" : "Continue";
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
