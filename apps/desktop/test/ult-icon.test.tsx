import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { UltIcon } from "../src/renderer/assets/ult-icon";
import { renderInLocale } from "./render-in-locale";

/** Whether the champion's ultimate icon is cached (#1183). */
const cache = vi.hoisted(() => ({ icons: false }));
vi.mock("../src/renderer/assets", async (original) => ({
	...(await original<typeof import("../src/renderer/assets")>()),
	useAssetSrc: (source: string, path: string) =>
		cache.icons ? `rift-asset://${source}/${path}` : undefined,
}));

afterEach(() => {
	cleanup();
	cache.icons = false;
});

test("#1183: shows the champion's own ultimate icon, named after the champion", async () => {
	cache.icons = true;
	const { container } = await renderInLocale(
		<UltIcon champion="Ahri" name="Ahri" />,
	);
	expect(screen.getByRole("img", { name: "Ahri's ultimate" })).toBeTruthy();
	expect(container.querySelector("img")?.getAttribute("src")).toBe(
		"rift-asset://cdragon/ults/Ahri.png",
	);
	// The word is only the fallback.
	expect(container.textContent).toBe("");
});

test("#1183: the accessible name reads in Spanish too", async () => {
	cache.icons = true;
	await renderInLocale(<UltIcon champion="Ahri" name="Ahri" />, "es-ES");
	expect(screen.getByRole("img", { name: "Definitiva de Ahri" })).toBeTruthy();
});

test("#1183: without the icon it keeps the word Ult, with the same name", async () => {
	const { container } = await renderInLocale(
		<UltIcon champion="Ahri" name="Ahri" />,
	);
	expect(container.querySelector("img")).toBeNull();
	expect(screen.getByRole("img", { name: "Ahri's ultimate" }).textContent).toBe(
		"Ult",
	);
	cleanup();
	const es = await renderInLocale(
		<UltIcon champion="Ahri" name="Ahri" />,
		"es-ES",
	);
	expect(es.container.textContent).toBe("Ulti");
});

test("#1183: an icon that fails to load falls back to the word", async () => {
	cache.icons = true;
	const { container } = await renderInLocale(
		<UltIcon champion="Ahri" name="Ahri" />,
	);
	const image = container.querySelector("img");
	if (!image) throw new Error("missing icon");
	fireEvent.error(image);
	expect(container.querySelector("img")).toBeNull();
	expect(container.textContent).toBe("Ult");
});

test("#1183: with no word as fallback it draws nothing visible without the icon", async () => {
	const { container } = await renderInLocale(
		<UltIcon champion="Ahri" name="Ahri" fallback="none" />,
	);
	expect(container.textContent).toBe("");
	expect(container.querySelector("img")).toBeNull();
});
