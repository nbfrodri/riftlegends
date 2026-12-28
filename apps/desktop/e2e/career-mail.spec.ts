import type { KeptMail } from "@rift-legends/contracts";
import { expectToFit } from "./fit";
import { expect, test } from "./fixtures";
import { editedCareer } from "./team-staff-flow";

// Plan 56, U1 (#2123): with more to read than fits, only its list scrolls.

/** The core as main reaches it, with RIFT_E2E_CORE. */
declare const riftCore: {
	query(body: string): Promise<{ ok: boolean; view: KeptMail }>;
};

test("a full mailbox scrolls in its list and not in the page", async ({
	playwright,
}, info) => {
	const { app, page } = await editedCareer(
		playwright,
		{ profileDir: info.outputPath("profile"), systemLocale: "es-ES" },
		() => {},
	);
	try {
		// Years of mail, without playing them.
		await app.evaluate(() => {
			const query = riftCore.query.bind(riftCore);
			riftCore.query = async (body) => {
				const answer = await query(body);
				if (JSON.parse(body).kind !== "career.keptMail" || !answer.ok)
					return answer;
				const messages = Array.from({ length: 30 }, (_, at) => ({
					kind: "offers",
					id: `offers-${at}`,
					position: 30 - at,
					news: null,
					team: "Gen.G",
					year: 2026,
					day: 1,
					player: "Chovy",
					offers: [
						{ club: "T1", fee: 900_000, clause: false, outcome: "stayed" },
					],
				}));
				return {
					...answer,
					view: { ...answer.view, messages, next: null } as never,
				};
			};
		});
		await page
			.getByRole("complementary")
			.getByRole("button", { name: /^Correo/ })
			.click();
		const list = page.getByRole("list", { name: "Para leer" });
		await expect(list.getByRole("button")).toHaveCount(30);
		await expectToFit(page, page.getByRole("article").getByRole("button"));
		await list.getByRole("button").last().scrollIntoViewIfNeeded();
		await expectToFit(page, page.getByRole("article").getByRole("button"));
	} finally {
		await app.close();
	}
});
