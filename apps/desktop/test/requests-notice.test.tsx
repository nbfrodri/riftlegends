import type { CareerOverview } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test } from "vitest";
import { RequestsNotice } from "../src/renderer/careers/requests-notice";

// Plan 17, R1 to R4 (#1618): Inicio says what the players ask for, and until when.

afterEach(cleanup);

type Requests = NonNullable<CareerOverview["requests"]>;
const requests = [
	{ player: "a", handle: "Emberjaw", kind: "renew", until: 27 },
	{ player: "b", handle: "Kilnara", kind: "minutes", until: 27 },
	{ player: "c", handle: "Ruvo", kind: "leave", until: 90 },
] as Requests;

async function show(locale: string, shown: Requests) {
	const i18n = await createI18n(locale);
	render(
		<I18nextProvider i18n={i18n}>
			<RequestsNotice requests={shown} year={2027} />
		</I18nextProvider>,
	);
	return screen
		.queryAllByRole("listitem")
		.map(({ textContent }) => textContent);
}

test.each([
	[
		"es-ES",
		"Peticiones de tus jugadores",
		[
			"Emberjaw quiere renovar su contrato Plazo: 28 ene",
			"Kilnara quiere jugar más Plazo: 28 ene",
			"Ruvo quiere irse del club Plazo: 1 abr",
		],
	],
	[
		"en-US",
		"Requests from your players",
		[
			"Emberjaw wants to renew their contract Deadline: Jan 28",
			"Kilnara wants to play more Deadline: Jan 28",
			"Ruvo wants to leave the club Deadline: Apr 1",
		],
	],
])("in %s, one line per request", async (locale, title, lines) => {
	expect(await show(locale, requests)).toEqual(lines);
	expect(screen.getByRole("status")).toBeDefined();
	expect(screen.getByRole("list", { name: title })).toBeDefined();
});

test("nothing without requests", async () => {
	expect(await show("es-ES", [])).toEqual([]);
	expect(screen.queryByRole("status")).toBeNull();
});
