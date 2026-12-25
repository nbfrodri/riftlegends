import type { CareerClubFans } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../draft/team-crest";
import type { FansText } from "./club-fans";
import { PERSON, person, STANDS, standOf, type Tone } from "./stand-geometry";

// The stand of the league (plan 30, U1; #2018), in three sizes: whole in
// Finances, a strip in the meeting and a corner of it on Inicio. The club's
// fans are lit; those who came this year, green, and those who left, in red.

const FILL: Record<Tone, string> = {
	mine: "var(--color-action)",
	light: "color-mix(in srgb, var(--color-line) 45%, var(--color-muted))",
	dark: "color-mix(in srgb, var(--color-line) 74%, var(--color-muted))",
};

const Edge = ({ path, up }: { path: string; up: boolean }) => (
	<path
		d={path}
		fill={up ? "var(--color-good)" : "none"}
		stroke={up ? "none" : "var(--color-bad)"}
		strokeWidth={2}
	/>
);

/** Without `label` it only draws what the text next to it says. */
export function Stand({
	fans,
	size,
	label,
	className,
	text,
}: {
	fans: CareerClubFans;
	size: keyof typeof STANDS;
	label?: string;
	className: string;
	/** Names the clubs over their blocks. */
	text?: FansText;
}) {
	const bowl = STANDS[size];
	const { clubs, team, moved } = fans;
	const change = moved?.change.fans ?? 0;
	const { blocks, edge } = useMemo(
		() => standOf({ clubs, team, change }, bowl),
		[clubs, team, change, bowl],
	);
	const drawing = (
		<>
			{blocks.map(({ team, tone, people }) => (
				<path key={team} d={people} fill={FILL[tone]} />
			))}
			{edge && <Edge path={edge} up={change > 0} />}
		</>
	);
	return (
		<svg
			viewBox={`0 0 ${bowl.width} ${bowl.height}`}
			className={className}
			{...(!label && { "aria-hidden": true })}
		>
			{label ? (
				<g role="img" aria-label={label} data-testid="stand">
					{drawing}
				</g>
			) : (
				drawing
			)}
			{text && <Crests blocks={blocks} text={text} />}
		</svg>
	);
}

/** How far from the centre the crests are, and the room of each. */
const CREST = { radius: 585, width: 68, height: 50 };

function Crests({
	blocks,
	text,
}: {
	blocks: ReturnType<typeof standOf>["blocks"];
	text: FansText;
}) {
	const { t } = useTranslation();
	const [cx, cy] = STANDS.big.centre;
	return (
		<foreignObject
			width={STANDS.big.width}
			height={STANDS.big.height}
			className="pointer-events-none"
		>
			<ul aria-label={t("career.fans.clubs", { league: text.league })}>
				{blocks.map(({ team, tone, angle }) => {
					const name = text.clubName(team);
					return (
						<li
							key={team}
							className="absolute"
							style={{
								left: cx + CREST.radius * Math.sin(angle) - CREST.width / 2,
								top: cy - CREST.radius * Math.cos(angle) - CREST.height / 2,
								width: CREST.width,
								height: CREST.height,
							}}
						>
							<Tooltip content={name}>
								<div
									role="img"
									aria-label={name}
									className="pointer-events-auto grid h-full place-items-center"
								>
									<TeamCrest
										id={team}
										name={name}
										className={tone === "mine" ? "size-[50px]" : "size-9"}
									/>
								</div>
							</Tooltip>
						</li>
					);
				})}
			</ul>
		</foreignObject>
	);
}

/** One of those who came, or of those who left. */
export const FanMark = ({
	up,
	className,
}: {
	up: boolean;
	className: string;
}) => (
	<svg viewBox="-7 -8 14 16" className={className} aria-hidden="true">
		<path
			d={PERSON}
			fill={up ? "var(--color-good)" : "none"}
			stroke={up ? "none" : "var(--color-bad)"}
			strokeWidth="1.3"
		/>
	</svg>
);

const CORNER = [0, 1, 2, 3, 4, 5].map((i) =>
	person(7.5 + (i % 3) * 13, i < 3 ? 8 : 24, 1.12),
);
const [, , CORNER_EDGE = ""] = CORNER;

/** A corner of the stand, with one who came or left. */
export const StandCorner = ({ up }: { up: boolean }) => (
	<svg viewBox="0 0 41 32" className="w-[41px]" aria-hidden="true">
		<path
			d={CORNER.filter((path) => path !== CORNER_EDGE).join("")}
			fill={FILL.mine}
		/>
		<Edge path={CORNER_EDGE} up={up} />
	</svg>
);
