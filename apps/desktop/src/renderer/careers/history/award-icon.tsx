import type { AwardKind } from "@rift-legends/contracts";
import { Award, Crown, type LucideIcon, Medal } from "lucide-react";

const ICONS: Record<AwardKind, [icon: LucideIcon, tone: string]> = {
	leagueMvp: [Crown, "text-warn"],
	finalsMvp: [Award, "text-warn"],
	allPro1: [Medal, "text-action"],
	allPro2: [Medal, "text-muted"],
	allPro3: [Medal, "text-muted"],
};

/** What someone was given, always beside its name or in a tooltip. */
export function AwardIcon({ award, size }: { award: AwardKind; size: number }) {
	const [Icon, tone] = ICONS[award];
	return (
		<Icon aria-hidden="true" size={size} strokeWidth={2.2} className={tone} />
	);
}
