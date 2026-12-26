// @vitest-environment happy-dom

import type { PhotoHead } from "@rift-legends/contracts/real-photos";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { withHead } from "../../shared/photo-head";
import { FramedPhoto } from "./framed-photo";
import { framing } from "./photo-framing";

afterEach(cleanup);

const url = "rift-asset://photos/players/faker.png";

test("a measured photo is framed on the head inside its slot", () => {
	const head: PhotoHead = {
		image: [784, 621],
		box: [200, 20, 380, 440],
		end: 621,
	};
	// As text: happy-dom drops a length with `min()`.
	const html = renderToStaticMarkup(
		<FramedPhoto
			src={withHead(url, head)}
			label="Faker"
			className="h-20 w-16"
			onError={vi.fn()}
		/>,
	);
	const slot = html.match(/<span[^>]*>/)?.[0] ?? "";
	expect(slot).toContain("h-20 w-16");
	expect(slot).toContain("overflow-hidden");
	expect(html).toContain(`height:${framing(head).height};`);
	expect(html).not.toContain("object-contain");
});

test("a photo nobody measured shows whole, so its head is never cut", () => {
	render(<FramedPhoto src={url} label="New" onError={vi.fn()} />);
	const photo = screen.getByRole<HTMLImageElement>("img", { name: "New" });
	expect(photo.className).toContain("object-contain");
	expect(photo.className).toContain("object-bottom");
	expect(photo.getAttribute("style")).toBeNull();
});

test("tells when the photo cannot be shown", () => {
	const failed = vi.fn();
	render(<FramedPhoto src={url} label="Gone" onError={failed} />);
	fireEvent.error(screen.getByRole("img", { name: "Gone" }));
	expect(failed).toHaveBeenCalledTimes(1);
});
