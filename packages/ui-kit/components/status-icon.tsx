import { useId, useState } from "react";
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
};

export type StatusIconProps = Common &
	(
		| { status: keyof typeof statusPaths; size?: 16 | 20 | 24 }
		| {
				status: "substitute";
				role: keyof typeof rolePaths;
				/** From 20 px: smaller, SUB cannot be read (#1873). */
				size?: 20 | 24;
				/** Official position image; the own icon replaces it while missing or broken. */
				src?: string | undefined;
		  }
	);

/** The position icon with SUB as a layer over its middle (#1873). */
function Substitute(props: {
	role: keyof typeof rolePaths;
	src?: string | undefined;
}) {
	const { role, src } = props;
	const mask = useId();
	const [failed, setFailed] = useState<string>();
	return (
		<>
			{/* A gap in the icon, so SUB reads over any background. */}
			<mask id={mask} maskUnits="userSpaceOnUse" width="24" height="24">
				<path d="M0 0h24v7H0z M0 17h24v7H0z" fill="#fff" stroke="none" />
			</mask>
			<g data-base mask={`url(#${mask})`}>
				{src && src !== failed ? (
					<image
						href={src}
						width="24"
						height="24"
						onError={() => setFailed(src)}
					/>
				) : (
					<path d={rolePaths[role]} />
				)}
			</g>
			<text
				x="12"
				y="15.6"
				textAnchor="middle"
				textLength="22"
				lengthAdjust="spacingAndGlyphs"
				fill="currentColor"
				stroke="none"
				className="font-extrabold font-sans text-[10.5px]"
			>
				SUB
			</text>
		</>
	);
}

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
					<Substitute role={props.role} src={props.src} />
				) : (
					<path d={statusPaths[props.status]} />
				)}
			</svg>
		</Tooltip>
	);
}
