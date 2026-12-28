import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { CareerSessionProvider } from "../src/renderer/careers/career-session";
import { PlayerAge } from "../src/renderer/player-age";
import { renderWithDraftCore } from "./draft-core";

afterEach(cleanup);

test("shows the age on the game date, 18 Jun 2027", async () => {
	await renderWithDraftCore(<PlayerAge birthDate="2000-06-18" />);
	expect(screen.getByText("27")).toBeTruthy();
	cleanup();
	await renderWithDraftCore(<PlayerAge birthDate="2000-06-19" />);
	expect(screen.getByText("26")).toBeTruthy();
});

test("marks an age taken from the year alone as approximate", async () => {
	await renderWithDraftCore(<PlayerAge birthDate="1999" />);
	expect(screen.getByText("~28")).toBeTruthy();
});

test("a missing date is a dash named 'Age unknown'", async () => {
	await renderWithDraftCore(<PlayerAge />);
	const dash = screen.getByRole("img", { name: "Age unknown" });
	expect(dash.textContent).toBe("—");
});

test("K3: in a career, the age is on the career's date: a birthday during the season adds a year", async () => {
	const inCareer = (date: string) => (
		<CareerSessionProvider
			session={1}
			date={date}
			year={2026}
			content="fictional"
		>
			<PlayerAge birthDate="2004-05-10" />
		</CareerSessionProvider>
	);
	await renderWithDraftCore(inCareer("2026-05-09"));
	expect(screen.getByText("21")).toBeTruthy();
	cleanup();
	await renderWithDraftCore(inCareer("2026-05-10"));
	expect(screen.getByText("22")).toBeTruthy();
	cleanup();
	// Outside a career the date stays 18 Jun 2027.
	await renderWithDraftCore(<PlayerAge birthDate="2004-05-10" />);
	expect(screen.getByText("23")).toBeTruthy();
});
