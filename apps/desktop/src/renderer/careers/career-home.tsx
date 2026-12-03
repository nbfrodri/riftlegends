import { useTranslation } from "react-i18next";

/** The career's session, already loaded by «Abrir» or «Continuar» (L3, L4). */
interface CareerSearch {
	session: number;
}

/** A session id, or nothing: the career route then goes back to the menu. */
export const parseCareerSearch = (
	search: Record<string, unknown>,
): Partial<CareerSearch> =>
	Number.isSafeInteger(search.session) && (search.session as number) > 0
		? { session: search.session as number }
		: {};

/**
 * The career's home until its layout arrives (plan 14, #813 and #815), which
 * takes over the session this route receives.
 */
export function CareerHome() {
	const { t } = useTranslation();
	return (
		<section className="px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<h1 className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading">
				{t("shell.nav.home")}
			</h1>
			<p className="mt-3 text-muted">{t("draft.placeholder")}</p>
		</section>
	);
}
