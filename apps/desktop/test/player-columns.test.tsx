import { createI18n } from "@rift-legends/i18n";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { CareerSessionProvider } from "../src/renderer/careers/career-session";
import type { DatabasePlayer } from "../src/renderer/database/database-filters";
import { usePlayerColumns } from "../src/renderer/database/player-columns";

const player = (id: string, birthDate: string) =>
	({ id, handle: id, birthDate }) as DatabasePlayer;

test("#1298: in a career, the age column sorts by the career's date, the one its cells show", async () => {
	const i18n = await createI18n("en");
	const careerDate = "2026-05-10";
	const wrapper = ({ children }: { children: ReactNode }) => (
		<I18nextProvider i18n={i18n}>
			<CareerSessionProvider
				session={1}
				date={careerDate}
				year={2026}
				content="fictional"
			>
				{children}
			</CareerSessionProvider>
		</I18nextProvider>
	);
	const { result } = renderHook(() => usePlayerColumns(), { wrapper });
	const age = result.current.columns.find((column) => column.id === "age");
	// Born 2004-05-10: 22 on the career's date, but 23 on the fixed 18 Jun 2027.
	const born = player("born", "2004-05-10");
	// Born 2004-12-01: 21 on the career's date, 22 on 18 Jun 2027.
	const later = player("later", "2004-12-01");
	expect(age?.value(born)).toBe(22);
	expect(age?.value(later)).toBe(21);
});
