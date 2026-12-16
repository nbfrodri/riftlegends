import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { DraftScreen } from "../src/renderer/draft/draft-screen";
import {
	confirm,
	firstAvailable,
	toBoard,
	toFirstPick,
} from "./draft-board-kit";
import { renderWithDraftCore } from "./draft-core";

afterEach(cleanup);

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

// #871 (user, 02-12): the notice of each ban or pick has no coloured stripe;
// its background is a soft gradient of its side's colour, from strong at one
// edge to transparent, and its text keeps AA contrast.
const caption = () =>
	document.querySelector<HTMLElement>("[data-draft-lock]") as HTMLElement;

test("the notice of each lock fades from its side's colour, with no stripe", async () => {
	const user = userEvent.setup();
	await renderWithDraftCore(<DraftScreen />);
	await toBoard(user);
	await user.click(firstAvailable());
	fireEvent.click(confirm());
	// Forge, on the blue side, bans first; then the rival, on the red side.
	for (const side of ["blue", "red"]) {
		await waitFor(() => expect(caption().dataset.side).toBe(side), {
			timeout: 3000,
		});
		const classes = caption().className;
		expect(classes).toMatch(/\bbg-linear-to-r\b/);
		expect(classes).toMatch(new RegExp(`\\bfrom-side-${side}/\\d+\\b`));
		expect(classes).toMatch(/\bto-transparent\b/);
		expect(classes).not.toMatch(/\bborder/);
	}
	expect(
		screen.getByRole("status", { name: "Draft confirmation" }),
	).toBeTruthy();
});

// #1290: the notice also shows, decorative, the icon of the champion and the
// logo of the team that picks or bans it (the name is already in the text).
test("the notice of a ban shows the champion icon and the team logo", async () => {
	const user = userEvent.setup();
	await renderWithDraftCore(<DraftScreen />);
	await toBoard(user);
	await user.click(firstAvailable());
	fireEvent.click(confirm());
	await waitFor(() => expect(caption().dataset.side).toBe("blue"), {
		timeout: 3000,
	});
	const icon = caption().querySelector("[data-lock-champion]");
	const logo = caption().querySelector("[data-lock-team]");
	expect(icon).toBeTruthy();
	expect(logo).toBeTruthy();
	for (const node of [icon, logo]) {
		expect(node?.closest("[aria-hidden='true']")).toBeTruthy();
		expect(node?.querySelector("[aria-label]")).toBeNull();
	}
});

test("the notice of a pick shows the champion icon and the team logo", async () => {
	const user = userEvent.setup();
	await renderWithDraftCore(<DraftScreen />);
	await toFirstPick(user);
	await user.click(firstAvailable());
	fireEvent.click(confirm());
	await waitFor(() => expect(caption().dataset.lockAction).toBe("pick"), {
		timeout: 3000,
	});
	expect(caption().querySelector("[data-lock-champion]")).toBeTruthy();
	expect(caption().querySelector("[data-lock-team]")).toBeTruthy();
});

// WCAG relative luminance and contrast of two #rrggbb colours.
const channel = (c: number) => {
	const v = c / 255;
	return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const rgb = (hex: string) =>
	[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [
		number,
		number,
		number,
	];
const luminance = ([r, g, b]: number[]) =>
	0.2126 * channel(r ?? 0) +
	0.7152 * channel(g ?? 0) +
	0.0722 * channel(b ?? 0);
const contrast = (a: number[], b: number[]) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

test("the text keeps AA contrast on the strongest end of each side's gradient", () => {
	const source = read("apps/desktop/src/renderer/draft/broadcast/scene.tsx");
	// Tailwind needs the whole class in the source: one per side.
	const alphas = [...source.matchAll(/from-side-(?:blue|red)\/(\d+)/g)].map(
		([, value]) => Number(value) / 100,
	);
	expect(alphas).toHaveLength(2);
	const alpha = Math.max(...alphas);
	expect(alpha).toBeGreaterThan(0);
	const tokens = read("packages/ui-kit/tokens.css");
	const all = (name: string) =>
		[
			...tokens.matchAll(
				new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, "gi"),
			),
		].map(([, hex]) => hex as string);
	const [panel] = all("panel");
	const [text] = all("text");
	const [muted] = all("muted");
	// The red side has a second value for colour blindness (#697).
	const sides = [...all("side-blue"), ...all("side-red")];
	expect(sides.length).toBeGreaterThanOrEqual(3);
	for (const side of sides) {
		const bg = rgb(panel as string).map((p, i) =>
			Math.round(p + ((rgb(side)[i] ?? 0) - p) * alpha),
		);
		expect(contrast(rgb(text as string), bg)).toBeGreaterThanOrEqual(4.5);
		expect(contrast(rgb(muted as string), bg)).toBeGreaterThanOrEqual(4.5);
	}
});
