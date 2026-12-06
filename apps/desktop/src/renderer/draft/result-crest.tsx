import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { teamName, useSeriesOptions } from "./session";
import { TeamCrest } from "./team-crest";

/** Fixed-size team art with the draft's usual offline fallback. */
export function ResultCrest(props: {
	team: string;
	className: string;
	label?: string;
}) {
	const options = useSeriesOptions();
	const name = teamName(options, props.team);
	return (
		<Tooltip content={props.label ?? name}>
			<span
				data-crest
				className="flex shrink-0"
				{...(props.label ? { role: "img", "aria-label": props.label } : {})}
			>
				<TeamCrest id={props.team} name={name} className={props.className} />
			</span>
		</Tooltip>
	);
}
