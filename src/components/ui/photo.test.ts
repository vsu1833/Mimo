import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar } from "./avatar";
import { CoverArt } from "./cover-art";
import { Photo } from "./photo";

const html = renderToStaticMarkup;

describe("Photo", () => {
  it("shows the picture, without telling another site where", () => {
    const remote = html(createElement(Photo, { src: "https://example.org/a.jpg", fill: true }));
    expect(remote).toContain('src="https://example.org/a.jpg"');
    expect(remote).toContain('referrerPolicy="no-referrer"');
  });

  it("shows what stands in for it where there's none", () => {
    const instead = createElement("i", null, "Recipe");
    expect(html(createElement(Photo, { src: null, instead, fill: true }))).toBe("<i>Recipe</i>");
    expect(html(createElement(Photo, { src: "", fill: true }))).toBe("");
  });
});

describe("pictures that can't be loaded", () => {
  it("leave someone's initials", () => {
    const { instead } = Avatar({ name: "Nora Quill", src: "/api/profile-images/x.jpg" }).props
      .children.props;
    expect(html(instead)).toBe(
      '<span aria-hidden="true">NQ</span><span class="sr-only">Nora Quill</span>',
    );
  });

  it("leave a collection's sign", () => {
    const { instead } = CoverArt({ cover: "https://example.org/a.jpg", images: [] }).props.children
      .props;
    expect(html(instead)).toContain("<svg");
  });

  // The browser's sign for a broken picture shows wherever nobody thought of it.
  it("are taken care of wherever a picture is drawn", () => {
    const src = join(process.cwd(), "src");
    const own = [
      // Pictures that come with the app.
      "components/brand/sample-wall.tsx",
      "features/content/components/card-parts.tsx",
      "features/content/components/content-row.tsx",
      "features/content/components/item-detail-dialog.tsx",
      "features/social/components/activity-item.tsx",
      "features/social/components/collection-card.tsx",
      // Read from the person's own device.
      "features/save/components/file-form.tsx",
      // Moderators should see that there was one.
      "features/moderation/components/moderation-parts.tsx",
    ];
    const careless = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => join(src, file))
      .filter((file) => {
        const code = readFileSync(file, "utf8");
        return /<img\b|<Image\b/.test(code) && !code.includes("onError");
      })
      .map((file) => relative(src, file).replaceAll("\\", "/"))
      .filter((file) => !own.includes(file));
    expect(careless).toEqual([]);
  });
});
