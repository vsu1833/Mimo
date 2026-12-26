import { describe, expect, it } from "vitest";
import { bestMatches, nameHas, typedMatch } from "./text-match";

const titles = (typed: string, list: string[]) =>
  bestMatches(typed, list, (title) => ({ title })).slice(0, 4);

describe("matching what has been typed so far", () => {
  it("knows a title from its first letters", () => {
    expect(typedMatch("3 idi", "3 Idiots")).toBe(3);
    expect(typedMatch("incep", "Inception")).toBe(3);
    expect(typedMatch("the godf", "The Godfather Part II")).toBe(3);
    expect(typedMatch("godf", "The Godfather")).toBe(3);
    expect(typedMatch("spiderm", "Spider-Man: No Way Home")).toBe(3);
  });

  it("doesn't mind spacing, accents, apostrophes or articles", () => {
    expect(typedMatch("3idiots", "3 Idiots")).toBe(4);
    expect(typedMatch("spider man", "Spiderman")).toBe(4);
    expect(typedMatch("godfather", "The Godfather")).toBe(4);
    expect(typedMatch("eaters den", "Eater’s Den")).toBe(4);
    expect(typedMatch("cafe lumen", "Café Lumen")).toBe(4);
  });

  it("finds part of a name with or without its accents", () => {
    expect(nameHas("Tiramisù", " tiramisu ")).toBe(true);
    expect(nameHas("Pasteis de Belem", "Belém")).toBe(true);
    expect(nameHas("Pastéis de Belém", "lisbon")).toBe(false);
    expect(nameHas("Anything", "")).toBe(true);
  });

  it("finds words anywhere, with only the last one unfinished", () => {
    expect(typedMatch("zelda br", "The Legend of Zelda: Breath of the Wild")).toBe(2);
    expect(typedMatch("ze breath", "The Legend of Zelda: Breath of the Wild")).toBe(0);
  });

  it("counts an author or a town, and forgives one wrong letter", () => {
    expect(typedMatch("hobbit tolk", "The Hobbit", "J.R.R. Tolkien")).toBe(1);
    expect(typedMatch("andy wei", "Project Hail Mary", "Andy Weir")).toBe(2);
    expect(typedMatch("eaters den vasco", "Eater's Den", "Vasco da Gama, Goa, India")).toBe(1);
    expect(typedMatch("incepton", "Inception")).toBe(1);
    expect(typedMatch("shawshenk", "The Shawshank Redemption")).toBe(1);
  });

  it("forgives letters that changed places or are doubled, but not two wrong ones", () => {
    expect(typedMatch("incpetion", "Inception")).toBe(1);
    expect(typedMatch("panckaes", "Blueberry Pancakes")).toBe(1);
    expect(typedMatch("panckaes", "Packages")).toBe(0);
    expect(typedMatch("colloseum", "Colosseum")).toBe(1);
    expect(typedMatch("inzeptoon", "Inception")).toBe(0);
  });

  it("leaves out what has nothing to do with it", () => {
    expect(typedMatch("celes", "Grand Theft Auto VI")).toBe(0);
    expect(typedMatch("eaters den", "Golden Eaters")).toBe(0);
    expect(typedMatch("", "Inception")).toBe(0);
    expect(typedMatch("…", "Inception")).toBe(0);
  });

  it("puts the closest first and otherwise keeps the source's order", () => {
    expect(
      titles("dark", ["Donnie Darko", "The Dark Knight", "Dark Shadows", "Dark", "Alien"]),
    ).toEqual(["Dark", "The Dark Knight", "Dark Shadows", "Donnie Darko"]);
    expect(titles("celes", ["Grand Theft Auto VI", "Celeste"])).toEqual(["Celeste"]);
  });
});
