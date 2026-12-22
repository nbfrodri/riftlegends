import { Button } from "@rift-legends/ui-kit/components/button";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useActiveSeason } from "./active-season";

/** Back to the screen a detail page was opened from, or to the season's home. */
export function BackButton({ className = "" }: { className?: string }) {
	const { t } = useTranslation();
	const router = useRouter();
	const navigate = useNavigate();
	const canGoBack = useCanGoBack();
	const { routes } = useActiveSeason();
	return (
		<Button
			variant="secondary"
			className={className}
			onClick={() =>
				canGoBack ? router.history.back() : void navigate({ to: routes.home })
			}
		>
			{t("competition.series.back")}
		</Button>
	);
}
