import type { ContentDatabase } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { CardFrame } from "../../database/card/card-frame";
import { Changes } from "../../database/card/development";
import { PlayerPortrait } from "../../draft/board/player-card";
import type { OpenPlayerCard } from "./player-alerts";

export function DevelopmentReport({
	players,
	trigger,
	openPlayer,
	onClose,
}: {
	players: ContentDatabase["players"];
	trigger: HTMLElement;
	openPlayer: OpenPlayerCard;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const title = t("development.title");
	return (
		<CardFrame
			label={title}
			closeLabel={t("career.meeting.close")}
			trigger={trigger}
			onClose={onClose}
		>
			{(close) => (
				<div className="flex min-w-0 flex-1 flex-col gap-4 p-5">
					<div className="flex items-center justify-between">
						<h2 className="font-bold font-display text-3xl">{title}</h2>
						{close}
					</div>
					<ul className="grid content-start gap-4 overflow-y-auto p-1">
						{players.map(({ id, handle, development }) => (
							<li key={id} className="grid grid-cols-[180px_1fr] gap-3">
								<button
									type="button"
									className="flex cursor-pointer flex-col items-center justify-center bg-canvas p-2 font-bold text-xl hover:text-action focus-visible:outline-2 focus-visible:outline-action"
									onClick={() => openPlayer({ player: id, trigger })}
								>
									<span aria-hidden>
										<PlayerPortrait id={id} handle={handle} size="h-16 w-14" />
									</span>
									{handle}
								</button>
								<div className="grid min-w-0 grid-cols-4 content-center gap-1">
									{development && <Changes year={development} />}
								</div>
							</li>
						))}
					</ul>
				</div>
			)}
		</CardFrame>
	);
}
