import { createI18n } from "@rift-legends/i18n";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nextProvider } from "react-i18next";

/**
 * Renders `ui` with the catalogs of a system locale (English by default),
 * under the one tooltip provider of the window. `tooltipDelay` sets its delay;
 * do not nest another provider in `ui`, or each opens its own tooltip (#1459).
 */
export async function renderInLocale(
	ui: ReactElement,
	locale = "en-US",
	{ tooltipDelay }: { tooltipDelay?: number } = {},
) {
	const i18n = await createI18n(locale);
	const tooltips = tooltipDelay === undefined ? {} : { delay: tooltipDelay };
	return render(
		<I18nextProvider i18n={i18n}>
			<TooltipProvider {...tooltips}>{ui}</TooltipProvider>
		</I18nextProvider>,
	);
}
