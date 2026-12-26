import type { CareerOverview } from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { AlertList } from "../src/renderer/careers/home/alerts";
import { useRequestAlerts } from "../src/renderer/careers/home/player-alerts";
import { renderInLocale } from "./render-in-locale";

// Plan 17, R1 to R4 (#1618): Inicio says what the players ask for, and until when.

afterEach(cleanup);

type Requests = NonNullable<CareerOverview["requests"]>;
const requests = [
	{ player: "a", handle: "Emberjaw", kind: "renew", until: 27 },
	{ player: "b", handle: "Kilnara", kind: "minutes", until: 27 },
	{ player: "c", handle: "Ruvo", kind: "leave", until: 90 },
] as Requests;

const openPlayer = vi.fn();
function Alerts({ shown }: { shown: Requests }) {
	return (
		<AlertList
			fallback={{ current: null }}
			alerts={useRequestAlerts({ requests: shown, year: 2028, openPlayer })}
		/>
	);
}

async function show(locale: string, shown: Requests) {
	await renderInLocale(<Alerts shown={shown} />, locale);
	return screen
		.queryAllByRole("listitem")
		.map(({ textContent }) => textContent);
}

test.each([
	[
		"es-ES",
		"Avisos",
		[
			"Emberjaw quiere renovar su contrato Hasta el 28 ene",
			"Kilnara quiere jugar más Hasta el 28 ene",
			"Ruvo quiere irse del club Hasta el 31 mar",
		],
	],
	[
		"en-US",
		"Alerts",
		[
			"Emberjaw wants to renew their contract Until Jan 28",
			"Kilnara wants to play more Until Jan 28",
			"Ruvo wants to leave the club Until Mar 31",
		],
	],
])("in %s, one line per request", async (locale, title, lines) => {
	expect(await show(locale, requests)).toEqual(lines);
	expect(screen.getByRole("status")).toBeDefined();
	expect(screen.getByRole("list", { name: title })).toBeDefined();
	// The whole notice is the button, and it opens the player.
	const button = screen.getByRole("button", { name: lines[1] as string });
	await userEvent.click(button);
	expect(openPlayer).toHaveBeenCalledWith({ player: "b", trigger: button });
});

test("nothing without requests", async () => {
	expect(await show("es-ES", [])).toEqual([]);
	expect(screen.queryByRole("status")).toBeNull();
});
