import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { librarySections } from "@/features/library/sections";
import {
  collectionsItem,
  isEditorPath,
  libraryItem,
  mainItems,
  saveStartOn,
  savedItem,
  showsOwnThings,
  spaceSections,
} from "./navigation";
import { Sidebar } from "./sidebar";

const page = vi.hoisted(() => ({ address: "/home" }));

vi.mock("next/navigation", () => ({
  usePathname: () => page.address,
  useRouter: () => ({ prefetch: () => {} }),
}));

const sidebarOn = (address: string) => {
  page.address = address;
  return renderToStaticMarkup(createElement(Sidebar));
};

const links = (html: string) => html.match(/<a [^>]*>/g) ?? [];
const hrefOf = (link: string) => /href="([^"]*)"/.exec(link)?.[1];
const lit = (address: string) =>
  links(sidebarOn(address))
    .filter((link) => link.includes('aria-current="page"'))
    .map(hrefOf);

describe("sidebar", () => {
  it("has the app's five places under the mark that leads Home, and nothing else", () => {
    const html = sidebarOn("/home");
    expect(links(html).map(hrefOf)).toEqual(["/home", ...mainItems.map(({ href }) => href)]);
    expect(mainItems).toHaveLength(5);
  });

  it("has notifications and the account at its foot", () => {
    const [places, foot] = sidebarOn("/home").split("</nav>");
    expect(places).not.toContain("<button");
    const buttons = foot.match(/<button [^>]*>/g) ?? [];
    expect(buttons.map((button) => /aria-label="([^"]*)"/.exec(button)?.[1])).toEqual([
      "Notifications",
      "Your account",
    ]);
  });

  it("shows icons only, and still says every name to a screen reader", () => {
    const html = sidebarOn("/home");
    const names = [...html.matchAll(/<span class="sr-only">([^<]*)<\/span>/g)].map(
      ([, name]) => name,
    );
    expect(names).toEqual(["Home", ...mainItems.map(({ label }) => label)]);
    expect(names.slice(1, 4)).toEqual(["Saved", "My Library", "Collections"]);
    const visible = html
      .replace(/<span class="sr-only">[^<]*<\/span>/g, "")
      .replace(/<[^>]*>/g, "");
    expect(visible).toBe("");
  });

  it("lights up the place a page is in", () => {
    expect(lit("/home")).toEqual(["/home"]);
    for (const saved of ["/saved", "/saved/videos", "/saved/notes"]) {
      expect(lit(saved)).toEqual([savedItem.href]);
    }
    for (const shelf of ["/library", "/library/movies", "/library/books/1", "/map"]) {
      expect(lit(shelf)).toEqual([libraryItem.href]);
    }
    for (const own of ["/library/collections", "/library/collections/1"]) {
      expect(lit(own)).toEqual([collectionsItem.href]);
    }
  });

  it("lights up nothing on pages that belong to none, or to all of them", () => {
    for (const elsewhere of [
      "/settings",
      "/profile",
      "/search",
      "/library/favorites",
      "/library/tags",
      "/library/trash",
      "/library/maps",
      "",
    ]) {
      expect(lit(elsewhere), elsewhere).toEqual([]);
    }
  });
});

describe("pages of someone's own things", () => {
  it("are read again when something was changed elsewhere", () => {
    for (const own of [
      "/home",
      "/saved",
      "/saved/videos",
      "/library/movies/1",
      "/library/collections",
      "/search",
      "/map",
      "/profile",
      "/settings",
    ]) {
      expect(showsOwnThings(own), own).toBe(true);
    }
  });

  it("aren't what others publish, which someone may be in the middle of", () => {
    for (const other of ["/community", "/community/following", "/p/1", "/u/ada", "/explore"]) {
      expect(showsOwnThings(other), other).toBe(false);
    }
  });

  it("aren't pages with something being edited", () => {
    for (const editor of ["/profile/edit", "/profile/maps/1", "/library/collections/1/arrange"]) {
      expect(showsOwnThings(editor), editor).toBe(false);
    }
    expect(showsOwnThings("/profile/maps")).toBe(true);
  });
});

describe("the lists of someone's things", () => {
  const reached = Object.values(spaceSections)
    .flat()
    .map(({ href }) => href);

  it("are all reached from the three places' own menus, and none twice", () => {
    const lists = librarySections.map(({ href }) => href);
    expect(new Set(reached).size).toBe(reached.length);
    expect([...reached, collectionsItem.href].sort()).toEqual(
      [...lists, "/library", "/library/maps"].sort(),
    );
  });

  it("keep what was saved apart from what's on a shelf", () => {
    const labels = (space: keyof typeof spaceSections) =>
      spaceSections[space].map(({ label }) => label);
    expect(labels("library")).toEqual([
      "Overview",
      "Movies",
      "TV shows",
      "Books",
      "Games",
      "Places",
      "Recipes",
    ]);
    expect(labels("saved")).toEqual([
      "All",
      "Articles",
      "Videos",
      "Social posts",
      "Websites",
      "Images",
      "Documents",
      "Notes & quotes",
    ]);
  });
});

describe("pages with a bar of their own", () => {
  it("are the ones where something is edited", () => {
    for (const editor of ["/profile/edit", "/profile/maps/1", "/library/collections/1/arrange"]) {
      expect(isEditorPath(editor), editor).toBe(true);
    }
    for (const other of ["/profile", "/profile/maps", "/library/collections/1", "/collections/a"]) {
      expect(isEditorPath(other), other).toBe(false);
    }
  });
});

describe("the Save button", () => {
  it("starts with what belongs on the shelf that's open", () => {
    expect(saveStartOn("/library/movies")).toEqual({ find: "movie" });
    expect(saveStartOn("/library/tv-shows/1")).toEqual({ find: "tv_show" });
    for (const elsewhere of ["/library", "/saved", "/home", "/library/collections"]) {
      expect(saveStartOn(elsewhere)).toBeUndefined();
    }
  });
});
