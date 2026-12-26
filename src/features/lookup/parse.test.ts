import { describe, expect, it } from "vitest";
import {
  bookGenres,
  genreLabel,
  isForeign,
  isWork,
  plain,
  plainNotes,
  platformLabel,
  readCookbookPage,
  runtimeLabel,
  shorten,
  withoutNote,
} from "./parse";

describe("telling films and games from everything around them", () => {
  const is = (type: "movie" | "game", description: string | null, title = "A title") =>
    isWork(type, { title, description }, false);

  it("keeps the work itself", () => {
    expect(is("movie", "2010 film by Christopher Nolan")).toBe(true);
    expect(is("movie", "2006 Japanese anime film")).toBe(true);
    expect(is("movie", "1999 film directed by David Fincher")).toBe(true);
    expect(is("movie", "2005 film based on a book")).toBe(true);
    expect(is("movie", "2002 American film about a screenwriter")).toBe(true);
    expect(is("movie", "2019 DC Comics superhero film")).toBe(true);
    expect(is("game", "1997 single-player console role-playing game")).toBe(true);
    expect(is("game", "2026 video game expansion")).toBe(true);
    expect(is("game", "2017 video game")).toBe(true);
    expect(is("game", "1996 video games")).toBe(true);
    expect(is("game", "Adventure video game in the Myst series by Ubisoft")).toBe(true);
  });

  it("leaves out soundtracks, characters, series and people", () => {
    expect(is("movie", "2010 soundtrack album by Hans Zimmer")).toBe(false);
    expect(is("movie", "Fictional film character")).toBe(false);
    expect(is("movie", "2017 video game")).toBe(false);
    expect(is("movie", "Film festival in Canada")).toBe(false);
    expect(is("game", "Video game series")).toBe(false);
    expect(is("game", "Australian indie game developer")).toBe(false);
    expect(is("game", "Former UK video game label")).toBe(false);
    expect(is("game", "Japanese video game designer")).toBe(false);
    expect(is("movie", "American film producer and screenwriter")).toBe(false);
    expect(is("game", null)).toBe(false);
  });

  it("goes by the title's own note first", () => {
    expect(is("game", "Action-adventure game", "God of War (2018 video game)")).toBe(true);
    expect(is("game", "Japanese adult visual novel", "Air (video game)")).toBe(true);
    expect(is("movie", "Biopic directed by Roman Polanski", "The Pianist (2002 film)")).toBe(true);
    expect(is("movie", "Fantasy by J. K. Rowling", "Harry Potter (film series)")).toBe(false);
  });

  it("accepts whatever has the facts of one, unless it's said to be something else", () => {
    const listed = (type: "movie" | "game", description: string) =>
      isWork(type, { title: "A title", description }, true);
    expect(listed("game", "2015 fighting game by Bandai Namco Entertainment")).toBe(true);
    expect(listed("game", "Multiplayer game creation platform")).toBe(true);
    expect(listed("game", "Expansion pack for StarCraft")).toBe(true);
    expect(listed("movie", "2006 mockumentary directed by Larry Charles")).toBe(true);
    expect(listed("movie", "American epic experimental drama (2011)")).toBe(true);
    expect(listed("movie", "2001–2003 films by Peter Jackson")).toBe(false);
    expect(listed("movie", "Animated short film series and media franchise")).toBe(false);
    expect(listed("game", "Animated television series (2008–2015)")).toBe(false);
    expect(listed("game", "Series of video games")).toBe(false);
    expect(listed("game", "2010 American film")).toBe(false);
  });
});

describe("what's written about a book", () => {
  it("is shown without its formatting", () => {
    expect(
      plainNotes(
        "From [wikipedia](https://en.wikipedia.org/wiki/Crime_and_Punishment):\r\n\r\n*Crime and Punishment* (IPA: \\[prɪ\\]) is a **novel**.\r\n\r\nSee [Notes (1)](https://example.com/a_(b)).\r\n\r\n---\r\n\r\nSee also:\r\n- [More](https://example.com)",
      ),
    ).toBe("Crime and Punishment (IPA: [prɪ]) is a novel.\n\nSee Notes (1).");
    expect(
      plainNotes("**From the *New York Times* bestselling author of *Norrell*, a novel.**"),
    ).toBe("From the New York Times bestselling author of Norrell, a novel.");
    expect(plainNotes("Two *stars* * and snake_case_words stay.")).toBe(
      "Two stars * and snake_case_words stay.",
    );
    expect(
      plainNotes("<p><i>Dune</i>, <b>a novel</b>.</p><p>It &amp; <i>its</i>'s sequels…</p>"),
    ).toBe("Dune, a novel.\nIt & its's sequels…");
    expect(plainNotes("A story.\n\n([source][1])\n\n  [1]: https://example.com")).toBe("A story.");
  });

  it("is told apart by its language", () => {
    const french =
      "Le Petit Prince est une œuvre de langue française, la plus connue d'Antoine de Saint-Exupéry.";
    expect(isForeign(french)).toBe(true);
    expect(isForeign("Metamorphosis (German: Die Verwandlung) is a novella by Franz Kafka.")).toBe(
      false,
    );
    expect(isForeign("Short and sweet.")).toBe(false);
  });
});

describe("wording details", () => {
  it("writes them the way the app does", () => {
    expect(genreLabel("science fiction film")).toBe("Science fiction");
    expect(genreLabel("film noir")).toBe("Film noir");
    expect(genreLabel("video game with LGBT character")).toBe("");
    expect(plain("<a>lemon</a> , juiced (<b>fresh</b> )")).toBe("lemon, juiced (fresh)");
    expect(platformLabel("Microsoft Windows")).toBe("PC");
    expect(platformLabel("Nintendo Switch")).toBe("Nintendo Switch");
    expect(runtimeLabel(148)).toBe("2 hr 28 min");
    expect(runtimeLabel(45)).toBe("45 min");
    expect(runtimeLabel(NaN)).toBeNull();
    expect(withoutNote("Paprika (2006 film)")).toBe("Paprika");
    expect(withoutNote("(500)")).toBe("(500)");
  });

  it("ends long text at a sentence", () => {
    expect(shorten("One two three. Four five six seven.", 20)).toBe("One two three.");
    expect(shorten("Short.", 20)).toBe("Short.");
    expect(shorten("abcd efgh ijkl mnop", 12)).toBe("abcd efgh…");
  });

  it("picks known genres out of library subjects, most given first", () => {
    expect(
      bookGenres([
        "hard science-fiction",
        "nyt:hardcover-fiction=2021-05-23",
        "Fiction, science fiction, general",
        "Astronauts",
        "Fiction, thrillers, suspense",
      ]),
    ).toEqual(["Science fiction", "Thriller"]);
    expect(bookGenres(["Astronauts"])).toEqual([]);
  });
});

describe("reading a Cookbook page", () => {
  const page = `
    <table class="infobox"><tbody>
      <tr><th scope="row" class="l">Servings</th><td class="d">4 to 6</td></tr>
      <tr><th scope="row" class="l">Time</th><td class="d">1&nbsp;hour</td></tr>
    </tbody></table>
    <p><a href="/x" title="Cookbook:Recipes">Recipes</a> | <a title="Cookbook:Cuisine of India">India</a></p>
    <p><b>Butter chicken</b> is an Indian dish popular in countries all over the world.</p>
    <div class="mw-heading"><h2 id="Ingredients">Ingredients</h2></div>
    <ul><li>50 g <a href="/m">tandoori masala</a> powder</li><li>&frac12; cup yoghurt</li></ul>
    <div class="mw-heading"><h2 id="Procedure">Procedure</h2></div>
    <h3>Sauce</h3><ol><li>Trim the chicken.</li><li>Fry it &amp; serve.</li></ol>
    <div class="mw-heading"><h2 id="Notes">Notes</h2></div><ul><li>Not a step.</li></ul>`;

  it("finds the ingredients, steps and facts, and nothing else", () => {
    const recipe = readCookbookPage(page);
    expect(recipe).toMatchObject({
      description: "Butter chicken is an Indian dish popular in countries all over the world.",
      servings: "4 to 6",
      totalTime: "1 hour",
      cuisine: "India",
      instructions: ["Trim the chicken.", "Fry it & serve."],
    });
    expect(recipe.ingredients).toHaveLength(2);
    expect(recipe.ingredients[0]).toBe("50 g tandoori masala powder");
  });

  it("reads ingredient tables and steps written as paragraphs", () => {
    const recipe = readCookbookPage(`
      <h2>Ingredients</h2><table><tbody><tr><th>Ingredient</th><th>Amount</th></tr>
      <tr><td>2 cups</td><td>flour</td></tr></tbody></table>
      <h2>Directions</h2><p>Mix.</p><p>Bake.</p>`);
    expect(recipe.ingredients).toEqual(["2 cups flour"]);
    expect(recipe.instructions).toEqual(["Mix.", "Bake."]);
    expect(recipe.servings).toBeNull();
  });
});
