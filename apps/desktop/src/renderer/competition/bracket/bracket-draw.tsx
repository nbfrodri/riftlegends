import type { BracketView } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";

/** Why the draw had to break a rule, in words; nothing when it broke none. */
export function BracketDraw({
	draw,
}: {
	draw: NonNullable<BracketView["draw"]>;
}) {
	const { t } = useTranslation();
	if (!draw.relaxed.length) return null;
	return (
		<div className="flex flex-col gap-0.5 text-muted text-xs">
			{draw.relaxed.map((rule) => (
				<p key={rule}>{t(`competition.draw.relaxed.${rule}`)}</p>
			))}
		</div>
	);
}
