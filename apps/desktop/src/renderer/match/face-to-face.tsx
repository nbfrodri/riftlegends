import type { MapSnapshot } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { panel, panelTable, panelTitle } from "./classes";
import { MIN_LEAD_SCALE } from "./face-to-face-gold-lead";
import { FaceToFaceHeaders } from "./face-to-face-headers";
import { FaceToFaceRow, type LanePlayer } from "./face-to-face-row";
import { type TeamNames, useGoldFormat } from "./scoreboard";
import type { SpellTimer } from "./spell-timers";

export type { LanePlayer } from "./face-to-face-row";

const roles = ["top", "jungle", "mid", "bot", "support"] as const;

/** Lane by lane, blue's player on the left and red's on the right, mirrored around the role. */
export function FaceToFace({
	snapshot,
	names,
	lineup,
	vision,
	down,
	spells,
}: {
	snapshot: MapSnapshot;
	lineup: ReadonlyMap<string, LanePlayer>;
	names: TeamNames;
	/** Each player's final vision score, once the game is over (`match.ended`). */
	vision?: ReadonlyMap<string, number> | undefined;
	/** Seconds until each dead player respawns; unknown in older logs (#531). */
	down?: ReadonlyMap<string, number> | undefined;
	/** Each player's two summoner spells and their cooldowns (#374). */
	spells?: ReadonlyMap<string, readonly SpellTimer[]> | undefined;
}) {
	const { t } = useTranslation();
	const format = useGoldFormat();
	const lines = roles.flatMap((role, i) => {
		const blue = snapshot.players[i];
		const red = snapshot.players[i + roles.length];
		return blue && red ? [{ role, blue, red }] : [];
	});
	const scale = Math.max(
		MIN_LEAD_SCALE,
		...lines.map(({ blue, red }) => Math.abs(blue.gold - red.gold)),
	);
	return (
		// #876: the table fills the panel and its rows share the height; photos,
		// spells and figures grow with the window from these two sizes.
		<section
			className={`${panel} flex h-full min-h-0 flex-col [--photo:clamp(48px,6.6vh,100px)] [--spell:clamp(24px,3.4vh,46px)]`}
		>
			<h2 className={panelTitle}>{t("draft.match.faceToFace")}</h2>
			<table
				aria-label={t("draft.match.faceToFace")}
				className={`${panelTable} h-full`}
			>
				{/* Stat columns 16 px apart (#450), wider on big windows; the players take the rest. */}
				<colgroup>
					<col />
					<col className="w-[clamp(66px,4.4vw,110px)]" />
					<col className="w-[clamp(44px,3vw,76px)]" />
					<col className="w-[clamp(60px,4vw,100px)]" />
					<col className="w-[clamp(80px,6vw,150px)]" />
					<col className="w-[clamp(60px,4vw,100px)]" />
					<col className="w-[clamp(44px,3vw,76px)]" />
					<col className="w-[clamp(66px,4.4vw,110px)]" />
					<col />
				</colgroup>
				<FaceToFaceHeaders names={names} />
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
							spells={spells}
							names={names}
							scale={scale}
							format={format}
						/>
					))}
				</tbody>
			</table>
		</section>
	);
}
