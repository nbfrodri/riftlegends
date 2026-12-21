import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { rolePaths } from "../components/role-icon";
import { StatusIcon } from "../components/status-icon";

afterEach(cleanup);

const plain = ["freeAgent", "coach", "streamer"] as const;
const labels = {
	freeAgent: ["Agente libre", "Free agent"],
	coach: ["Coach", "Coach"],
	streamer: ["Streamer", "Streamer"],
} as const;

test.each(plain.flatMap((s) => labels[s].map((l) => [s, l] as const)))(
	"%s renders a named SVG icon (%s)",
	(status, label) => {
		render(<StatusIcon status={status} label={label} />);
		const icon = screen.getByRole("img", { name: label });
		expect(icon.getAttribute("viewBox")).toBe("0 0 24 24");
		expect(icon.getAttribute("stroke")).toBe("currentColor");
		expect(icon.querySelector("[data-mark]")).toBeNull();
		expect(icon.childElementCount).toBeGreaterThan(0);
	},
);

test("each plain status has its own drawing", () => {
	const { container } = render(
		plain.map((s) => <StatusIcon key={s} status={s} label={s} />),
	);
	const drawings = [...container.querySelectorAll("svg")].map(
		(i) => i.innerHTML,
	);
	expect(new Set(drawings).size).toBe(plain.length);
});

const roles = Object.keys(rolePaths) as (keyof typeof rolePaths)[];

test.each(roles)("a substitute %s has SUB over its position icon", (role) => {
	const { container } = render(
		<StatusIcon status="substitute" role={role} label="Suplente" />,
	);
	const icon = screen.getByRole("img", { name: "Suplente" });
	expect(icon.querySelector("text")?.textContent).toBe("SUB");
	expect(icon.querySelector("[data-base] path")?.getAttribute("d")).toBe(
		rolePaths[role],
	);
	expect(container.querySelector("image")).toBeNull();
});

test("a substitute uses the official position icon, or the own one if it breaks", () => {
	const { container } = render(
		<StatusIcon
			status="substitute"
			role={roles[0] ?? "top"}
			label="Suplente"
			src="rift-asset://cdragon/roles/top.png"
		/>,
	);
	const image = container.querySelector("image");
	expect(image?.getAttribute("href")).toBe(
		"rift-asset://cdragon/roles/top.png",
	);
	expect(container.querySelector("text")?.textContent).toBe("SUB");
	if (image) fireEvent.error(image);
	expect(container.querySelector("image")).toBeNull();
	expect(container.querySelector("[data-base] path")).not.toBeNull();
	expect(container.querySelector("text")?.textContent).toBe("SUB");
});

test("sets the size and carries the tooltip text", () => {
	render(<StatusIcon status="coach" label="Coach" size={16} />);
	const icon = screen.getByRole("img", { name: "Coach" });
	expect(icon.getAttribute("width")).toBe("16");
	expect(icon.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
		"Coach",
	);
});

test("the coach whistle keeps the classic silhouette: a round chamber and a mouthpiece", () => {
	render(<StatusIcon status="coach" label="Coach" />);
	const d = screen
		.getByRole("img", { name: "Coach" })
		.querySelector("path")
		?.getAttribute("d");
	// An arc for the chamber (A…) and the mouthpiece line (M10 5v4).
	expect(d).toMatch(/A7 7/);
	expect(d).toContain("M10 5v4");
});

test("the coach whistle sits centred in its box, level with the text", () => {
	render(<StatusIcon status="coach" label="Coach" />);
	const d =
		screen
			.getByRole("img", { name: "Coach" })
			.querySelector("path")
			?.getAttribute("d") ?? "";
	// The mouthpiece top and the chamber (radius 7, so 14 tall) span y 5 to 19:
	// centred on 12 in the 24 box.
	expect(d).toContain("M21 5a1");
	expect(d).toMatch(/A7 7 0 1 1 9 5z$/);
});
