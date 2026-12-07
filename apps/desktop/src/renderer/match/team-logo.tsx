import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { TeamCrest } from "../draft/team-crest";

/**
 * A team as its logo alone (#1049): the name never fits beside the map, so it
 * is the accessible name and the tooltip. `label` replaces the name as the
 * accessible name when the logo stands in a phrase («Stolen by Forge»).
 */
export function TeamLogo({
	id,
	name,
	label = name,
	className,
}: {
	id: string;
	name: string;
	label?: string;
	className: string;
}) {
	return (
		<Tooltip content={name}>
			<span role="img" aria-label={label} className="inline-flex text-(--side)">
				<TeamCrest id={id} name={name} className={className} />
			</span>
		</Tooltip>
	);
}
