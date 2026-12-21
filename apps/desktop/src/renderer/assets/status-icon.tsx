import {
	StatusIcon,
	type StatusIconProps,
} from "@rift-legends/ui-kit/components/status-icon";
import { useTranslation } from "react-i18next";

type Props =
	| { status: "freeAgent" | "coach" | "streamer"; size?: 16 | 20 | 24 }
	| {
			status: "substitute";
			role: Extract<StatusIconProps, { status: "substitute" }>["role"];
			size?: 16 | 20 | 24;
	  };

/** A player or staff status icon with its translated name (#1791). */
export function PlayerStatusIcon(props: Props) {
	const { t } = useTranslation();
	const label =
		props.status === "substitute"
			? t("database.status.sub")
			: t(`status.${props.status}`);
	return <StatusIcon {...props} label={label} />;
}
