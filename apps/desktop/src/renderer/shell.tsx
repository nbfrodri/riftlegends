import { Button } from "@rift-legends/ui-kit/components/button";
import {
	Outlet,
	useCanGoBack,
	useNavigate,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";
import { PanelsTopLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CaptionActions } from "./title-bar";

export function Shell() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const router = useRouter();
	const canGoBack = useCanGoBack();
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const settings = pathname === "/ajustes";
	// The career has «Menú principal» in its sidebar (plan 14, M3).
	const career = pathname === "/carrera" || pathname.startsWith("/carrera/");

	return (
		<>
			{pathname !== "/" && !career && (
				<CaptionActions>
					<Button
						variant="ghost"
						onClick={() =>
							settings && canGoBack
								? router.history.back()
								: void navigate({ to: "/", replace: true })
						}
					>
						<PanelsTopLeft aria-hidden="true" size={16} />
						{t(settings ? "menu.back" : "menu.title")}
					</Button>
					{pathname === "/sandbox" && (
						<>
							<Button
								variant="ghost"
								className="ml-auto"
								onClick={() => void navigate({ to: "/sandbox/calendario" })}
							>
								{t("shell.nav.calendar")}
							</Button>
							<Button
								variant="ghost"
								onClick={() => void navigate({ to: "/sandbox/mercado" })}
							>
								{t("shell.nav.market")}
							</Button>
						</>
					)}
				</CaptionActions>
			)}
			<main className="min-h-0 min-w-0 flex-1 overflow-auto">
				<Outlet />
			</main>
		</>
	);
}
