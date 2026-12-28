import { DatabaseSync } from "node:sqlite";
import type { Locator, Page, PlaywrightWorkerArgs } from "@playwright/test";
import { expectToFit } from "./fit";
import { expect, test } from "./fixtures";
import { measureCard, misfits } from "./player-card-fit";
import { editedCareer } from "./team-staff-flow";

// Plan 17, U1 to U3 (#1620): what other clubs offer, what players answer and
// what they ask for, from the home to their message and their card (#2123). The offers are put in the
// saved career, to have them all at once; what each answer does is the core's.

type Contract = {
	player?: string;
	salary: number;
	buyout: number;
};

/** Three players of Gen.G's with an offer, a clause and a request, and one of T1's. */
const WHO = {
	sold: "Kiin",
	paid: "Ruler",
	leaves: "Canyon",
	wanted: "Painter",
};
const BUYER = "Hanwha Life Esports";

function seedOffers(file: string) {
	const db = new DatabaseSync(file);
	try {
		const state = JSON.parse(
			String(db.prepare("SELECT state FROM state").get()?.state),
		);
		const contractOf = (player: string): Contract => {
			const found = (state.contracts as Contract[]).find(
				(contract) => contract.player === player,
			);
			if (!found) throw new Error(`${player} has no contract`);
			return found;
		};
		const offer = (from: string, player: string, terms: object) => {
			const { salary } = contractOf(player);
			return {
				offerId: `market-2026-0-${from}-${player}`,
				from,
				to: "Gen.G",
				player,
				kind: "transfer",
				round: 1,
				fee: 0,
				salary,
				years: 2,
				season: 2026,
				window: 0,
				status: "received",
				...terms,
			};
		};
		const sold = contractOf(WHO.sold);
		const wanted = contractOf(WHO.wanted);
		state.market.negotiations = [
			offer(BUYER, WHO.sold, {
				fee: Math.round(sold.buyout / 4),
				salary: sold.salary * 3,
			}),
			offer("T1", WHO.paid, {
				kind: "buyout",
				fee: contractOf(WHO.paid).buyout,
			}),
			offer("Gen.G", WHO.wanted, {
				to: "T1",
				// More than its price: what is left is what he asks for today.
				fee: Math.round(wanted.buyout * 0.9),
				salary: Math.round(wanted.salary * 0.6),
				round: 2,
				status: "open",
				asks: { by: "player", amount: wanted.salary },
			}),
		];
		state.market.requests = [
			{
				player: WHO.leaves,
				kind: "leave",
				window: 0,
				until: 28,
				status: "open",
			},
		];
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
	} finally {
		db.close();
	}
}

const words = {
	"es-ES": {
		currency: "usd",
		alerts: "Avisos",
		home: "Inicio",
		waiting: "Esperan tu respuesta",
		contract: "Contrato",
		askMore: "Pedir más",
		ask: /^Pedir \d/,
		nowOffers: `${BUYER} ofrece ahora`,
		sell: "Vender",
		gone: `${WHO.sold} ficha por ${BUYER}`,
		offer: `${BUYER} ofrece`,
		deny: "Negarse",
		put: "Poner en venta",
		listed: `${WHO.leaves} está en venta`,
		refuse: "Rechazar",
	},
	"en-US": {
		currency: "eur",
		alerts: "Alerts",
		home: "Home",
		waiting: "Waiting for your answer",
		contract: "Contract",
		askMore: "Ask for more",
		ask: /^Ask for €/,
		nowOffers: `${BUYER} now offers`,
		sell: "Sell",
		gone: `${WHO.sold} signs for ${BUYER}`,
		offer: `${BUYER} offers`,
		deny: "Say no",
		put: "Put up for sale",
		listed: `${WHO.leaves} is up for sale`,
		refuse: "Refuse",
	},
} as const;

const SIZES = [
	[1920, 1080],
	[1280, 720],
] as const;

/** The open card fits at both sizes, whatever its wheel lights. */
async function fits(page: Page, dialog: Locator) {
	for (const [width, height] of SIZES) {
		await page.setViewportSize({ width, height });
		await expect
			.poll(() => misfits(dialog, 6), `${width}x${height}`)
			.toEqual([]);
	}
}

type Words = (typeof words)[keyof typeof words];

/** The home of the career, and what each test does in it. */
function homeOf(page: Page, text: Words) {
	const alerts = page.getByRole("list", { name: text.alerts });
	const dialog = page.getByRole("dialog");
	const button = (name: string | RegExp) =>
		dialog.getByRole("button", { name, exact: true });
	const goHome = () =>
		page
			.getByRole("complementary")
			.getByRole("button", { name: text.home, exact: true })
			.click();
	const answer = page.getByRole("article").getByRole("button");
	const open = async (player: string) => {
		await goHome();
		// The whole notice is the button, with the keyboard too.
		await alerts.getByRole("button", { name: player }).focus();
		await page.keyboard.press("Enter");
		// Its message is the one open, and leads to the card.
		await expect(page.getByRole("article")).toContainText(player);
		await expectToFit(page, answer);
		await answer.focus();
		await page.keyboard.press("Enter");
		await expect(
			dialog.getByRole("radio", { name: text.contract }),
		).toBeChecked();
		await expect(dialog.getByRole("region").first()).toBeVisible();
	};
	return { alerts, dialog, button, open, goHome, answer };
}

for (const [systemLocale, text] of Object.entries(words)) {
	const career = (
		playwright: PlaywrightWorkerArgs["playwright"],
		profileDir: string,
	) =>
		editedCareer(
			playwright,
			{ profileDir, systemLocale, currency: text.currency },
			seedOffers,
		);

	test(`offers and requests fit and return to their message in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await career(
			playwright,
			testInfo.outputPath("profile"),
		);
		try {
			const { dialog, open, answer } = homeOf(page, text);
			for (const player of Object.values(WHO)) {
				await open(player);
				await fits(page, dialog);
				await page.keyboard.press("Escape");
				await expect(dialog).toBeHidden();
				await expect(answer).toBeFocused();
			}
		} finally {
			await app.close();
		}
	});

	test(`offers are answered from the home in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await career(
			playwright,
			testInfo.outputPath("profile"),
		);
		try {
			const { alerts, dialog, button, open, goHome } = homeOf(page, text);
			// A paid clause leaves nothing to refuse.
			await open(WHO.paid);
			await expect(button(text.refuse)).toBeDisabled();
			await expect(button(text.askMore)).toBeDisabled();
			await page.keyboard.press("Escape");

			// Asking for the clause brings a better offer, and that one is taken.
			await open(WHO.sold);
			await button(text.askMore).focus();
			await page.keyboard.press("Enter");
			await page.keyboard.press("End");
			// The keyboard is seen on the thumb, which holds the focused input.
			await expect(dialog.locator(":has(> input[type=range]:focus)")).toHaveCSS(
				"outline-style",
				"solid",
			);
			await expect(button(text.ask)).toBeVisible();
			await expect
				.poll(() => measureCard(dialog))
				.toMatchObject({ overflow: 0, cut: [] });
			await button(text.ask).click();
			const told = dialog.getByRole("status").first();
			await expect(told).toContainText(text.nowOffers);
			await expect(told).toBeFocused();
			await expect
				.poll(() => measureCard(dialog))
				.toMatchObject({ overflow: 0, cut: [] });
			await button(text.sell).click();
			await expect(told).toHaveText(text.gone);
			await expect(button(text.sell)).toBeHidden();
			await expect
				.poll(() => measureCard(dialog))
				.toMatchObject({ overflow: 0, cut: [] });
			await page.keyboard.press("Escape");
			// The next message that waits is open, with the focus on its row.
			await expect(
				page
					.getByRole("list", { name: text.waiting })
					.getByRole("button")
					.first(),
			).toBeFocused();
			await goHome();
			await expect(
				alerts.getByRole("button", { name: text.offer }),
			).toHaveCount(0);
			// His sale is news of the user's club (plan 22, U1).
			await expect(alerts.getByRole("button", { name: WHO.sold })).toHaveCount(
				1,
			);

			// What he asks for is granted.
			await open(WHO.leaves);
			await expect(button(text.deny)).toBeEnabled();
			await button(text.put).click();
			await expect(told).toHaveText(text.listed);
			await page.keyboard.press("Escape");
			await goHome();
			// The paid clause, the player who asks for more and the news.
			await expect(alerts.getByRole("button")).toHaveCount(3);
		} finally {
			await app.close();
		}
	});
}
