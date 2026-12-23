import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import {
	CircleHelp,
	Minus,
	Signal,
	SignalHigh,
	SignalLow,
	SignalMedium,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TeamProfile } from "./team-text";

const pairs = [
	["top", "jungle"],
	["mid", "jungle"],
	["bot", "support"],
] as const;

function level(value: number | undefined) {
	if (value === undefined)
		return ["unknown", CircleHelp, "text-muted"] as const;
	if (value < 50) return ["low", SignalLow, "text-bad"] as const;
	if (value === 50) return ["normal", Minus, "text-muted"] as const;
	if (value < 70) return ["good", SignalMedium, "text-good"] as const;
	if (value < 80) return ["high", SignalHigh, "text-good"] as const;
	return ["excellent", Signal, "text-good"] as const;
}

export function TeamChemistry({ profile }: { profile: TeamProfile }) {
	const { t } = useTranslation();
	const label = t("competition.team.chemistry");
	const roles = new Map(
		profile.players.map((player) => [player.id, player.role]),
	);
	return (
		<section aria-label={label} className="flex flex-col gap-1.5">
			<h2 className="font-semibold text-[13px] text-muted uppercase tracking-[0.055em]">
				{label}
			</h2>
			<div className="grid grid-cols-3 bg-panel py-2 text-[clamp(12px,1vw,16px)]">
				{pairs.map(([first, second]) => {
					const entry = profile.chemistry.find(
						({ a, b }) =>
							(roles.get(a) === first && roles.get(b) === second) ||
							(roles.get(b) === first && roles.get(a) === second),
					);
					const [key, Icon, color] = level(entry?.value);
					const word = t(`competition.team.chemistry.${key}`);
					const pair = t("competition.team.chemistry.pair", {
						first: t(`market.role.${first}`),
						second: t(`market.role.${second}`),
					});
					return (
						<Tooltip
							key={first}
							focusable
							content={t("competition.team.chemistry.effect")}
						>
							<span
								role="img"
								aria-label={`${pair}, ${word}`}
								className="flex flex-col items-center gap-0.5"
							>
								<span>{pair}</span>
								<span
									className={`flex items-center gap-1 font-semibold ${color}`}
								>
									<Icon aria-hidden="true" size={16} />
									{word}
								</span>
							</span>
						</Tooltip>
					);
				})}
			</div>
		</section>
	);
}
