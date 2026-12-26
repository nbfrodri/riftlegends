import { useTranslation } from "react-i18next";

/** «2.º», where a team finished. */
export function useFinish() {
	const { t } = useTranslation();
	return (place: number) =>
		t("career.fans.finish", { count: place, ordinal: true });
}
