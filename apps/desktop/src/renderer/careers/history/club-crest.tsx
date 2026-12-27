import { cn } from "@rift-legends/ui-kit/lib/utils";
import { OnlyNamed, PastCrest } from "../../draft/team-crest";
import type { PastClub } from "./history-view";

/** Drawn to go on white: on the app's background they can hardly be seen. */
const DARK_LOGOS = new Set([
	"NaJin Sword",
	"Royal Club",
	"Samsung Blue",
	"Samsung White",
]);

/** The crest a club had that year; a dark one, on a light plate. */
export const ClubCrest = ({
	club: { team },
	className,
}: {
	club: PastClub;
	className: string;
}) => (
	<PastCrest
		team={team}
		className={cn(
			className,
			DARK_LOGOS.has(team) && "bg-[#d5dbe5] p-px text-canvas",
		)}
	/>
);

/** The crest alone, which says `name` or whose it is. */
export const NamedClubCrest = ({
	club,
	name = club.name,
	className,
}: {
	club: PastClub;
	name?: string;
	className: string;
}) => (
	<OnlyNamed name={name}>
		<ClubCrest club={club} className={className} />
	</OnlyNamed>
);
