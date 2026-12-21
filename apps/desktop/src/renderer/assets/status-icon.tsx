import {
	StatusIcon,
	type StatusIconProps,
} from "@rift-legends/ui-kit/components/status-icon";
import { useTranslation } from "react-i18next";
import { useAssetSrc } from ".";

type Named<T> = T extends unknown ? Omit<T, "label" | "src"> : never;

/** A player or staff status icon with its translated name (#1791). */
export function PlayerStatusIcon(props: Named<StatusIconProps>) {
	const { t } = useTranslation();
	const role = props.status === "substitute" ? props.role : "top";
	const src = useAssetSrc("cdragon", `roles/${role}.png`);
	return props.status === "substitute" ? (
		<StatusIcon {...props} src={src} label={t("database.status.sub")} />
	) : (
		<StatusIcon {...props} label={t(`status.${props.status}`)} />
	);
}
