import type { MapSnapshot } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { panel, panelTable, panelTitle } from "./classes";
import { MIN_LEAD_SCALE } from "./face-to-face-gold-lead";
import { FaceToFaceHeaders } from "./face-to-face-headers";
import {
	FaceToFaceRow,
	type JungleFarm,
	type LanePlayer,
} from "./face-to-face-row";
import { type TeamNames, useGoldFormat } from "./scoreboard";
import type { SpellTimer, UltTimer } from "./spell-timers";

export type { LanePlayer } from "./face-to-face-row";

const roles = ["top", "jungle", "mid", "bot", "support"] as const;

// Size the shared tracks for 12/10/18, 427 and 28.914 respectively,
// including the stat cells' 4 px of horizontal padding.
const statColumns = {
	kda: "w-[calc(4.6*var(--stat-size)+0.25rem)]",
	cs: "w-[calc(2.2*var(--stat-size)+0.25rem)]",
	gold: "w-[calc(3.55*var(--stat-size)+0.25rem)]",
	// Two digits with no padding, so the names keep 10 characters at 1280 px (#1202).
	level: "w-[calc(1.4*var(--stat-size))]",
};

/** Lane by lane, blue's player on the left and red's on the right, mirrored around the role. */
export function FaceToFace({
	snapshot,
	names,
	lineup,
	vision,
	down,
	downFraction,
	spells,
	ults,
	jungle,
}: {
	snapshot: MapSnapshot;
	lineup: ReadonlyMap<string, LanePlayer>;
	names: TeamNames;
	/** Each player's final vision score, once the game is over (`match.ended`). */
	vision?: ReadonlyMap<string, number> | undefined;
	/** Seconds until each dead player respawns; unknown in older logs (#531). */
	down?: ReadonlyMap<string, number> | undefined;
	/** The share of each death still to wait, for the sweep over the photo (#1496). */
	downFraction?: ReadonlyMap<string, number> | undefined;
	/** Each player's two summoner spells and their cooldowns (#374). */
	spells?: ReadonlyMap<string, readonly SpellTimer[]> | undefined;
	/** Each player's ultimate and its cooldown (#1183). */
	ults?: ReadonlyMap<string, UltTimer> | undefined;
	/** The junglers' Farming; unknown in older logs (#2247). */
	jungle?: JungleFarm | undefined;
}) {
	const { t } = useTranslation();
	const format = useGoldFormat();
	const lines = roles.flatMap((role, i) => {
		const blue = snapshot.players[i];
		const red = snapshot.players[i + roles.length];
		return blue && red ? [{ role, blue, red }] : [];
	});
	// Older logs have no levels: no column for them (#1202).
	const showLevel = lines.some(
		({ blue, red }) => blue.level !== undefined || red.level !== undefined,
	);
	const scale = Math.max(
		MIN_LEAD_SCALE,
		...lines.map(({ blue, red }) => Math.abs(blue.gold - red.gold)),
	);
	return (
		// #876: the table fills the panel and its rows share the height; photos,
		// spells and figures grow with the window. Keep room for the spell
		// timers and for the respawn countdown over the portrait.
		<section
			className={`${panel} flex h-full min-h-0 flex-col [--photo:clamp(50px,6.1vh,94px)] [--spell:calc((var(--photo)-2px)/2)] [--clock:clamp(12px,1.428vh,19.32px)] [--spell-track:max(var(--spell),calc(var(--clock)*2.2))] [--respawn-size:clamp(17px,2.244vh,34px)]`}
		>
			<h2 className={panelTitle}>{t("draft.match.faceToFace")}</h2>
			<table
				aria-label={t("draft.match.faceToFace")}
				className={`${panelTable} h-full [--stat-size:clamp(15px,1.05vw,23px)]`}
			>
				{/* The stat tracks grow with the figures; the player columns share the remaining width. */}
				<colgroup>
					<col />
					{showLevel && <col className={statColumns.level} />}
					<col className={statColumns.kda} />
					<col className={statColumns.cs} />
					<col className={statColumns.gold} />
					<col className="w-[clamp(60px,4.7vw,150px)]" />
					<col className={statColumns.gold} />
					<col className={statColumns.cs} />
					<col className={statColumns.kda} />
					{showLevel && <col className={statColumns.level} />}
					<col />
				</colgroup>
				<FaceToFaceHeaders names={names} showLevel={showLevel} />
				<tbody>
					{lines.map(({ role, blue, red }) => (
						<FaceToFaceRow
							key={role}
							role={role}
							blue={blue}
							red={red}
							lineup={lineup}
							vision={vision}
							down={down}
							downFraction={downFraction}
							spells={spells}
							ults={ults}
							jungle={jungle}
							names={names}
							scale={scale}
							format={format}
							showLevel={showLevel}
						/>
					))}
				</tbody>
			</table>
		</section>
	);
}
