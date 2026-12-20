import { rolePaths } from "./role-icon";
import { Tooltip } from "./tooltip";

const statusPaths = {
	// A price tag with its hole: a player without a club.
	freeAgent: "M4 4h8l8 8-8 8-8-8z M8 8h2v2H8z",
	// A whistle: round chamber and mouthpiece (Lucide `whistle`, ISC), one unit
	// higher so it sits centred in the box.
	coach: "M10 5v4 M21 5a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.675A7 7 0 1 1 9 5z",
	// A screen with a play mark.
	streamer: "M3 5h18v12H3z M9 21h6 M10 8v6l5-3z",
};

type Common = {
	/** Accessible name and tooltip text, from the i18n catalogs. */
	label: string;
	size?: 16 | 20 | 24;
};

export type StatusIconProps = Common &
	(
		| { status: keyof typeof statusPaths }
		| { status: "substitute"; role: keyof typeof rolePaths }
	);

/** Own status icons in the Caja style (#1791): they work offline. */
export function StatusIcon(props: StatusIconProps) {
	const { label, size = 20 } = props;
	return (
		<Tooltip content={label}>
			<svg
				width={size}
				height={size}
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth={2}
				strokeLinejoin="bevel"
				role="img"
				aria-label={label}
				className="inline-block shrink-0"
			>
				{props.status === "substitute" ? (
					<>
						<path d={rolePaths[props.role]} transform="scale(0.75)" />
						<path
							data-mark="substitute"
							d="M15 15h7v7h-7z"
							fill="currentColor"
						/>
					</>
				) : (
					<path d={statusPaths[props.status]} />
				)}
			</svg>
		</Tooltip>
	);
}
