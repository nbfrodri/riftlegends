import { RouterProvider } from "@tanstack/react-router";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import type { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

/** Opens the menu with one saved career and «Continuar» into its home. */
export async function openCareer(
	careers: ReturnType<typeof careersCore>,
	locale = "es-ES",
	assets = fakeAssets(),
) {
	const apis = careers.apis();
	const router = createAppRouter();
	await renderWithCore(
		<AssetsProvider api={assets.api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		locale,
		"fictional",
		apis.careers,
	);
	const user = userEvent.setup();
	const es = locale === "es-ES";
	await user.click(
		await within(
			await screen.findByRole("region", { name: es ? "Carrera" : "Career" }),
		).findByRole("button", { name: es ? "Continuar" : "Continue" }),
	);
	const sidebar = within(
		await screen.findByRole("complementary", {
			name: es ? "Barra lateral" : "Sidebar",
		}),
	);
	await screen.findByRole("heading", {
		level: 1,
		name: es ? "Inicio" : "Home",
	});
	const next = async () =>
		user.click(
			await sidebar.findByRole("button", {
				name: es ? "Continuar" : "Continue",
			}),
		);
	return { user, router, sidebar, next, ...apis };
}

/** The button of the message that is open in «Correo», the most urgent. */
export async function openMessage(user: ReturnType<typeof userEvent.setup>) {
	await user.click(
		await screen.findByRole("button", { name: /^(Correo|Mail), / }),
	);
	return within(await screen.findByRole("article")).getByRole("button");
}
