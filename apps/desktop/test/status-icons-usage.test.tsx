import { createI18n } from "@rift-legends/i18n";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test } from "vitest";
import { PlayerStatusIcon } from "../src/renderer/assets/status-icon";

afterEach(cleanup);

// A literal `role="…"` reads as an ARIA role to the linter.
const position = { role: "mid" } as const;

test.each([
	["es-ES", ["Agente libre", "Coach", "Streamer", "Suplente"]],
	["en-US", ["Free agent", "Coach", "Streamer", "Sub"]],
] as const)("status icons are named in %s", async (locale, names) => {
	const i18n = await createI18n(locale);
	render(
		<I18nextProvider i18n={i18n}>
			<PlayerStatusIcon status="freeAgent" />
			<PlayerStatusIcon status="coach" />
			<PlayerStatusIcon status="streamer" />
			<PlayerStatusIcon status="substitute" {...position} />
		</I18nextProvider>,
	);
	for (const name of names)
		expect(screen.getByRole("img", { name })).toBeTruthy();
});
