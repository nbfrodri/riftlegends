// @vitest-environment happy-dom

import type { PhotoHead } from "@rift-legends/contracts/real-photos";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { withHead } from "../../shared/photo-head";
import { TeamPhoto } from "./team-photo";

afterEach(cleanup);

const head: PhotoHead = {
	image: [784, 621],
	box: [200, 20, 380, 440],
	end: 621,
};
const photo = (name: string) =>
	withHead(`rift-asset://photos/players/${name}.png`, head);
const mate = (id: string, src?: string, near = 1) => ({
	id,
	src,
	near,
	onError: vi.fn(),
	drawing: <i data-testid="drawing" />,
	caption: id,
});

test("each one is in the photo and their name under them, from left to right", () => {
	const { container } = render(
		<TeamPhoto
			people={[mate("Siwoo", photo("siwoo")), mate("Onyu")]}
			label="Team"
			strip={36}
		/>,
	);
	expect(
		screen.getAllByRole("listitem").map(({ textContent }) => textContent),
	).toEqual(["Siwoo", "Onyu"]);
	expect(container.querySelectorAll("img")).toHaveLength(1);
	expect(screen.getAllByTestId("drawing")).toHaveLength(1);
});

test("a photo nobody measured leaves its place to the drawing", () => {
	const { container } = render(
		<TeamPhoto
			people={[mate("New", "rift-asset://new.png")]}
			label="Team"
			strip={36}
		/>,
	);
	expect(container.querySelector("img")).toBeNull();
	expect(screen.getAllByTestId("drawing")).toHaveLength(1);
});

test("who is nearer is in front, and a photo that fails says so", () => {
	const [behind, front] = [mate("a", photo("a")), mate("b", photo("b"), 1.2)];
	const { container } = render(
		<TeamPhoto people={[behind, front]} label="Team" strip={36} />,
	);
	const [first, second] = [
		...container.querySelectorAll<HTMLElement>("[data-slot=mate]"),
	];
	expect(Number(second?.style.zIndex)).toBeGreaterThan(
		Number(first?.style.zIndex),
	);
	fireEvent.error(container.querySelectorAll("img")[1] as HTMLElement);
	expect(front.onError).toHaveBeenCalledTimes(1);
	expect(behind.onError).not.toHaveBeenCalled();
});

test("without a strip, a reader has the names and the pointer their tooltip", () => {
	const people = [{ ...mate("Siwoo", photo("siwoo")), name: "Siwoo" }];
	const { container } = render(
		<TeamPhoto people={people} label="Team" strip={0} />,
	);
	const list = screen.getByRole("list", { name: "Team" });
	expect(list.classList.contains("sr-only")).toBe(true);
	expect(screen.getByRole("listitem").textContent).toBe("Siwoo");
	const slot = container.querySelector<HTMLElement>("[data-slot=mate]");
	expect(slot?.dataset.tooltip).toBe("Siwoo");
});
