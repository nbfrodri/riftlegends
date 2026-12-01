import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useReducedMotion } from "../lib/use-reduced-motion";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	delete document.documentElement.dataset.motion;
});

function Probe() {
	return <p>{useReducedMotion() ? "reduced" : "full"}</p>;
}

const systemReduces = () => {
	const media = window.matchMedia("(prefers-reduced-motion: reduce)");
	vi.spyOn(media, "matches", "get").mockReturnValue(true);
	vi.spyOn(window, "matchMedia").mockReturnValue(media);
};

// Plan 32, A1 and A2: "Like the system" follows the system; "Always" marks
// <html> with data-motion="reduce" and reduces even when the system does not.
test("follows the system when <html> is not marked", () => {
	render(<Probe />);
	expect(screen.getByText("full")).toBeTruthy();
	cleanup();
	systemReduces();
	render(<Probe />);
	expect(screen.getByText("reduced")).toBeTruthy();
});

test("reduces when <html> is marked, even if the system does not ask", () => {
	document.documentElement.dataset.motion = "reduce";
	render(<Probe />);
	expect(screen.getByText("reduced")).toBeTruthy();
});

test("updates when the mark changes while mounted", async () => {
	render(<Probe />);
	expect(screen.getByText("full")).toBeTruthy();
	document.documentElement.dataset.motion = "reduce";
	expect(await screen.findByText("reduced")).toBeTruthy();
	await act(async () => {
		delete document.documentElement.dataset.motion;
	});
	expect(await screen.findByText("full")).toBeTruthy();
});
