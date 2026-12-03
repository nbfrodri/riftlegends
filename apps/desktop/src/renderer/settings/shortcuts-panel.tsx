import { Kbd } from "@rift-legends/ui-kit/components/kbd";
import { Fragment, useId } from "react";
import { useTranslation } from "react-i18next";

// Plan 32, K1: the keyboard shortcuts, read-only. Each entry mirrors a handler
// in the code: the career's sidebar, the window controls, the champion card and the board
// (draft/board), the swap in Roles and the calendar grid (#593).

export const SHORTCUT_GROUPS = [
	{
		id: "general",
		title: "settings.shortcuts.group.general",
		items: [
			{ text: "settings.shortcuts.general.sidebar", keys: ["altB"] },
			{ text: "settings.shortcuts.general.fullScreen", keys: ["f11"] },
			{ text: "settings.shortcuts.general.close", keys: ["esc"] },
			{ text: "settings.shortcuts.general.move", keys: ["arrows"] },
			{ text: "settings.shortcuts.general.ends", keys: ["home", "end"] },
			{ text: "settings.shortcuts.general.press", keys: ["enter", "space"] },
		],
	},
	{
		id: "draft",
		title: "settings.shortcuts.group.draft",
		items: [
			{ text: "settings.shortcuts.draft.card", keys: ["rightClick", "i"] },
			{ text: "settings.shortcuts.draft.clear", keys: ["esc"] },
			{ text: "settings.shortcuts.draft.pool", keys: ["arrows"] },
			{ text: "settings.shortcuts.draft.select", keys: ["enter", "space"] },
			{ text: "settings.shortcuts.draft.swap", keys: ["esc"] },
		],
	},
	{
		id: "calendar",
		title: "settings.shortcuts.group.calendar",
		items: [
			{ text: "settings.shortcuts.calendar.day", keys: ["arrows"] },
			{ text: "settings.shortcuts.calendar.week", keys: ["home", "end"] },
			{
				text: "settings.shortcuts.calendar.period",
				keys: ["pageUp", "pageDown"],
			},
			{ text: "settings.shortcuts.calendar.open", keys: ["enter", "space"] },
		],
	},
] as const;

type Group = (typeof SHORTCUT_GROUPS)[number];

function ShortcutGroup({ group }: { group: Group }) {
	const { t } = useTranslation();
	const titleId = useId();
	return (
		<section
			aria-labelledby={titleId}
			className="flex min-w-0 flex-col border border-line p-[clamp(12px,1.15vw,18px)]"
		>
			<h2
				id={titleId}
				className="font-bold font-display text-[clamp(15px,1.2vw,19px)] leading-[1.1] tracking-[-0.035em]"
			>
				{t(group.title)}
			</h2>
			<dl className="mt-3 flex flex-col gap-[clamp(10px,1.6vh,16px)]">
				{group.items.map((item) => (
					<div key={item.text}>
						<dt className="flex flex-wrap items-center gap-1.5">
							{item.keys.map((key, index) => (
								<Fragment key={key}>
									{index > 0 && (
										<span className="text-[13px] text-muted">
											{t("settings.shortcuts.or")}
										</span>
									)}
									<Kbd className="h-6 px-1.5 text-[13px] text-text">
										{t(`settings.shortcuts.key.${key}`)}
									</Kbd>
								</Fragment>
							))}
						</dt>
						<dd className="mt-1 text-[14px] text-muted leading-snug">
							{t(item.text)}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}

/** Settings > Shortcuts: what each key does, grouped by where it works. */
export function ShortcutsPanel() {
	return (
		<div className="grid grid-cols-3 gap-[clamp(12px,1.15vw,18px)]">
			{SHORTCUT_GROUPS.map((group) => (
				<ShortcutGroup key={group.id} group={group} />
			))}
		</div>
	);
}
