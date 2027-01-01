import type { ElectronApplication, Locator, Page } from "@playwright/test";
import type { NewsItem, OpenPromise } from "@rift-legends/contracts";
import {
	askedCareer,
	askedInstead,
	LAST_CHANCE,
	WAGES_OVER_CAP,
	withNewsOf,
} from "./career-decision-flow";
import { enterCareer } from "./career-entry-flow";
import { expectToFit } from "./fit";
import { expect, test } from "./fixtures";
import { openSaved } from "./team-staff-flow";

// Plan 55, U1 and U2 (#2090): a decision answered in Correo and another one in
// Noticias, with three answers that fit in the smallest window, and closed in
// the middle.

const section = (page: Page, name: RegExp) =>
	page.getByRole("complementary").getByRole("button", { name });
const card = (page: Page) => page.getByRole("article");

/** Out to the menu and in again: Home had already read the question. */
async function enterAgain(app: ElectronApplication, page: Page) {
	await section(page, /^(Menú principal|Main menu)$/).click();
	await enterCareer(app, () =>
		page
			.getByRole("region", { name: /^(Carrera|Career)$/ })
			.getByRole("button", { name: /^(Continuar|Continue)$/ })
			.click(),
	);
}

/** Nothing of the card is cut or goes over anything else. */
async function expectWhole(page: Page, article: Locator) {
	const send = article.getByRole("button", {
		name: /^(Responder|Answer)$/,
	});
	await expectToFit(page, send);
	await page.setViewportSize({ width: 1280, height: 720 });
	const cut = await article.getByRole("radiogroup").evaluate((group) =>
		[...group.querySelectorAll("label")].flatMap((label) => {
			const box = label.getBoundingClientRect();
			return [...label.querySelectorAll("b, li, p")].flatMap((part) => {
				const { bottom, right } = part.getBoundingClientRect();
				return bottom > box.bottom + 0.5 || right > box.right + 0.5
					? [part.textContent]
					: [];
			});
		}),
	);
	expect(cut).toEqual([]);
}

test("a decision of the board is answered in the mail with the keyboard", async ({
	playwright,
}, info) => {
	test.slow();
	const launch = {
		profileDir: info.outputPath("profile"),
		systemLocale: "es-ES" as const,
	};
	const first = await askedCareer(playwright, launch);
	try {
		await first.page
			.getByRole("list", { name: "Avisos" })
			.getByRole("button", { name: /^El reto/ })
			.click();
		const answers = card(first.page).getByRole("radio");
		await expect(answers).toHaveCount(3);
		await expectWhole(first.page, card(first.page));
		// Chosen and not sent: closing the game leaves it as it was.
		await answers.first().focus();
		await first.page.keyboard.press("Space");
		await expect(answers.first()).toBeChecked();
	} finally {
		await first.app.close();
	}

	const { app, page } = await openSaved(playwright, {
		...launch,
		currency: undefined,
	});
	try {
		await section(page, /^Correo/).click();
		const answers = card(page).getByRole("radio");
		await expect(answers).toHaveCount(3);
		await expect(card(page).getByRole("radio", { checked: true })).toHaveCount(
			0,
		);
		const later = card(page).getByRole("radio", {
			name: "«Acepto, sin adelanto»",
		});
		await expect(later).toHaveAccessibleDescription(
			/\+[\d.]+\s\$ para fichar, el año que viene Si cumples −[\d.]+\s\$/,
		);
		await answers.first().focus();
		await page.keyboard.press("ArrowDown");
		await expect(later).toBeChecked();
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		await expect(
			card(page).getByRole("button", { name: "Responder" }),
		).toBeFocused();
		await page.keyboard.press("Enter");

		await expect(card(page).getByRole("radio")).toHaveCount(0);
		await expect(card(page)).toContainText("«Acepto, sin adelanto»");
		await expect(
			card(page).getByRole("heading", { name: "El reto" }),
		).toBeFocused();

		await section(page, /^Noticias$/).click();
		await expect(
			page.getByRole("region", { name: "Tus promesas" }),
		).toContainText("Hasta que acabe el split");
		await section(page, /^Finanzas$/).click();
		await expect(
			page.getByRole("region", { name: "Pendiente para 2027" }),
		).toContainText("El reto");
	} finally {
		await app.close();
	}
});

test("a decision of the press is answered in the news", async ({
	playwright,
}, info) => {
	test.slow();
	const { app, page } = await askedCareer(playwright, {
		profileDir: info.outputPath("profile"),
		systemLocale: "es-ES",
	});
	try {
		// No situation of theirs yet (#2091).
		await askedInstead(app, { asker: "press" });
		await enterAgain(app, page);
		await page
			.getByRole("list", { name: "Avisos" })
			.getByRole("button", { name: /^El reto/ })
			.click();
		await expect(
			page.getByRole("heading", { level: 1, name: "Noticias" }),
		).toBeVisible();
		await expectWhole(page, card(page));
		await card(page).getByText("«Acepto»").click();
		await card(page).getByRole("button", { name: "Responder" }).click();
		await expect(card(page).getByRole("radio")).toHaveCount(0);
		await expect(card(page)).toContainText("«Acepto»");
	} finally {
		await app.close();
	}
});

/** As many stories as a week may have, with the longest names there are. */
function fullWeek(): NewsItem[] {
	const clubs = ["Fukuoka SoftBank HAWKS gaming", "LYON (2024 American Team)"];
	const [club = "", rival = ""] = clubs;
	const competition = "LCP";
	const stories = [
		["regular", "regular", { club, rival, competition, place: 1 }],
		["qualified", "qualified", { competition: "worlds", clubs }],
		["playoffs", "playoffsOut", { competition, clubs, count: 4 }],
		["balance", "balance", { club, competition, spent: 19_380_000 }],
		["danger", "dangerNextUnnamed", { club }],
		["ranking", "ranking", { club, rival }],
		["streak", "streakWins", { club, rival, count: 7, score: [2, 1] }],
		["event", "eventOut", { competition: "msi", clubs, count: 3 }],
	] as const;
	return stories.map(([kind, template, values], at) => ({
		...{ id: `${kind}:${at}`, class: kind, template, variant: 0 },
		values: { leagues: [competition], ...values } as never,
		...{ figure: null, fives: [], people: [], clubs: clubs as never },
		...{ importance: 1, closeness: "world", day: 8, link: { to: "ranking" } },
	}));
}
const promise = (dilemma: string): OpenPromise => ({
	...{ dilemma, situation: "wages-over-cap", on: { kind: "wagesUnderCap" } },
	kept: [{ kind: "transfers", season: "next", amount: 260_000, share: 0 }],
	broken: [{ kind: "transfers", season: "next", amount: -156_000, share: 0 }],
	...{ day: 160, progress: { value: 8_900_000, goal: 8_500_000 } },
});

/** What of the text and the figure of a story is not seen in its tile. */
const cutIn = (tile: Locator) =>
	tile.evaluate((button) => {
		const text = button.querySelector("b");
		const mark = text?.parentElement?.previousElementSibling;
		const parts = [...(text ? [text] : []), ...(mark?.children ?? [])];
		return parts.flatMap((part) => {
			const own = part.getBoundingClientRect();
			const box = (part.parentElement ?? button).getBoundingClientRect();
			const isSeen =
				own.top >= box.top - 1 &&
				own.bottom <= box.bottom + 1 &&
				own.right <= box.right + 1;
			return isSeen ? [] : [part.textContent];
		});
	});

// Six are the most that keep their detail, and eight, the most there are.
for (const [systemLocale, count, promises] of [
	["es-ES", 8, [promise("first"), promise("second")]],
	["en-US", 8, [promise("first"), promise("second")]],
	["es-ES", 6, []],
] as const)
	test(`the ${count} stories next to a decision can be read in ${systemLocale}`, async ({
		playwright,
	}, info) => {
		test.slow();
		const { app, page } = await askedCareer(playwright, {
			profileDir: info.outputPath("profile"),
			systemLocale,
		});
		try {
			await askedInstead(app, { asker: "press" });
			await withNewsOf(app, {
				items: fullWeek().slice(-count),
				promises,
			});
			await page.setViewportSize({ width: 1280, height: 720 });
			await enterAgain(app, page);
			await section(page, /^(Noticias|News)/).click();
			const stories = page
				.getByRole("list", { name: /^(Más noticias|More news)$/ })
				.getByRole("button");
			await expect(stories).toHaveCount(count);
			for (const story of await stories.all()) {
				await story.scrollIntoViewIfNeeded();
				await expect(story).toBeInViewport({ ratio: 1 });
				expect(await cutIn(story)).toEqual([]);
			}
			await expectWhole(page, card(page));
		} finally {
			await app.close();
		}
	});

for (const [systemLocale, last, cap, word] of [
	[
		"es-ES",
		"La última oportunidad",
		"Los sueldos no caben",
		/Hasta que cierre el mercado, el 28 sept Retiras tus ofertas a 12/,
	],
	[
		"en-US",
		"The last chance",
		"The wages do not fit",
		/Until the market closes, on Sep 28 You withdraw your offers to 12/,
	],
] as const)
	test(`the other decisions of the board fit in ${systemLocale}`, async ({
		playwright,
	}, info) => {
		test.slow();
		const { app, page } = await askedCareer(playwright, {
			profileDir: info.outputPath("profile"),
			systemLocale,
		});
		try {
			for (const [change, name] of [
				[LAST_CHANCE, last],
				[WAGES_OVER_CAP, cap],
			] as const) {
				await askedInstead(app, change);
				await enterAgain(app, page);
				await section(page, /^(Correo|Mail)/).click();
				await expect(
					card(page).getByRole("heading", { name, exact: true }),
				).toBeVisible();
				await expect(card(page).getByRole("radio")).toHaveCount(
					change.options?.length ?? 0,
				);
				if (change === LAST_CHANCE)
					await expect(
						card(page).getByRole("radio").last(),
					).toHaveAccessibleDescription(word);
				await expectWhole(page, card(page));
			}
		} finally {
			await app.close();
		}
	});
