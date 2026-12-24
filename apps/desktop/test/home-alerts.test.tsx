import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { AlertList } from "../src/renderer/careers/home/alerts";
import { renderInLocale } from "./render-in-locale";

// The list with every alert of the home (#1996) while alerts come and go.

afterEach(cleanup);

let show: (count: number) => void;

function Home() {
	const heading = useRef<HTMLHeadingElement>(null);
	const [count, setCount] = useState(5);
	show = (next) => act(() => setCount(next));
	const alerts = Array.from({ length: count }, (_, at) => ({
		key: `${at}`,
		picture: null,
		text: `Aviso ${at}`,
	}));
	return (
		<>
			<h1 ref={heading} tabIndex={-1}>
				Inicio
			</h1>
			<AlertList alerts={alerts} fallback={heading} />
		</>
	);
}

beforeEach(async () => {
	await renderInLocale(<Home />, "es-ES");
	await userEvent.click(screen.getByRole("button", { name: "2 avisos más" }));
});

const dialog = () => screen.getByRole("dialog", { name: "Avisos" });
const close = () =>
	userEvent.click(within(dialog()).getByRole("button", { name: "Cerrar" }));

test("stays open and keeps the focus while the alerts change", async () => {
	const opened = dialog();
	const focused = within(opened).getByRole("button", { name: "Cerrar" });
	focused.focus();
	for (const count of [4, 0, 6]) {
		show(count);
		expect(dialog()).toBe(opened);
		expect(within(opened).queryAllByRole("listitem")).toHaveLength(count);
		expect(document.activeElement).toBe(focused);
	}
	await close();
	expect(screen.queryByRole("dialog")).toBeNull();
	show(7);
	expect(screen.queryByRole("dialog")).toBeNull();
});

test("closed, the focus goes to the heading if its button is gone", async () => {
	show(4);
	await close();
	expect(document.activeElement).toBe(screen.getByRole("heading"));
});

test("is not part of what is announced", () => {
	expect(screen.getByRole("status").contains(dialog())).toBe(false);
});
