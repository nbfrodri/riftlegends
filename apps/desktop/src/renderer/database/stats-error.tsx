import { Button } from "@rift-legends/ui-kit/components/button";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";

export function StatsError({
	error,
	refetch,
}: {
	error: Error;
	refetch: () => Promise<unknown>;
}) {
	const { t } = useTranslation();
	return (
		<div className="flex flex-col items-start gap-3">
			<CoreErrorMessage error={error} />
			<Button variant="secondary" onClick={() => void refetch()}>
				{t("settings.content.retry")}
			</Button>
		</div>
	);
}
