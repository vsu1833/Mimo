import { describe, expect, it } from "vitest";
import { decodeEntities, extractReadableText, objectAfter, parsePage, readArticle } from "./html";
import { detailsForType, formatDuration, structuredFromJsonLd } from "./structured";

const page = `<!doctype html><html lang="en"><head>
<title>Lemon Tart &amp; Friends | Kitchen</title>
<meta property="og:title" content="Grandma&#39;s Lemon Tart">
<meta property="og:description" content="A bright, buttery tart.">
<meta property="og:image" content="/img/tart.jpg">
<meta name="author" content="Rose Baker">
<link rel="icon" href="/favicon.ico">
<link rel="canonical" href="https://kitchen.example/tart">
<link rel="icon" href="javascript:alert(1)">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
 {"@type":"WebPage","name":"x"},
 {"@type":"Recipe","name":"Lemon Tart","author":{"@type":"Person","name":"Rose Baker"},
  "recipeYield":["8","8 slices"],"prepTime":"PT30M","cookTime":"PT1H5M","recipeCuisine":"French",
  "recipeIngredient":["200 g flour","100 g butter","3 lemons"],
  "recipeInstructions":[{"@type":"HowToStep","text":"Make the pastry."},{"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Bake &amp; cool."}]}]}
]}</script>
<script type="application/ld+json">{ this is broken</script>
</head><body><nav><p>Home Recipes About Contact Newsletter Signup Today</p></nav>
<article><h1>Lemon tart</h1>
<p>This tart has been in our family for three generations and it never fails to impress.</p>
<p>The secret is cold butter and patience: rest the dough overnight before rolling it out.</p>
<script>alert("x")</script>
<p>Bake the shell blind, then fill it with the lemon curd and return it to the oven briefly.</p>
<aside><p>Related: twenty other tarts you might enjoy this coming weekend and beyond.</p></aside>
</article><footer><p>Copyright Kitchen Example, all rights reserved, forever and ever.</p></footer></body></html>`;

describe("parsePage", () => {
  const parsed = parsePage(page, "https://kitchen.example/tart?utm=1");

  it("reads the title, meta tags, icons and canonical link", () => {
    expect(parsed.title).toBe("Lemon Tart & Friends | Kitchen");
    expect(decodeEntities(parsed.meta["og:title"])).toBe("Grandma's Lemon Tart");
    expect(parsed.meta["author"]).toBe("Rose Baker");
    expect(parsed.icons).toEqual(["https://kitchen.example/favicon.ico"]);
    expect(parsed.canonical).toBe("https://kitchen.example/tart");
    expect(parsed.lang).toBe("en");
  });

  it("collects JSON-LD nodes (including @graph) and ignores broken blocks", () => {
    expect(parsed.jsonLd.map((node) => node["@type"])).toEqual(["WebPage", "Recipe"]);
  });

  it("maps a schema.org Recipe to recipe details", () => {
    const data = structuredFromJsonLd(parsed.jsonLd)!;
    expect(data.type).toBe("recipe");
    expect(data.title).toBe("Lemon Tart");
    expect(data.author).toBe("Rose Baker");
    expect(data.details).toMatchObject({
      servings: "8 slices",
      prep_time: "30 min",
      cook_time: "1 hr 5 min",
      cuisine: "French",
      ingredients: ["200 g flour", "100 g butter", "3 lemons"],
      instructions: ["Make the pastry.", "Bake & cool."],
    });
  });

  it("keeps only the article's prose", () => {
    const text = extractReadableText(page, 100)!;
    expect(text).toContain("three generations");
    expect(text).toContain("rest the dough overnight");
    expect(text).not.toMatch(/alert|Newsletter|Related|Copyright/);
  });

  it("returns nothing when a page has too little prose", () => {
    expect(extractReadableText("<body><p>Short.</p></body>")).toBeNull();
  });
});

describe("structured data", () => {
  it("doesn't credit a page's author with the book or show it describes", () => {
    const article = structuredFromJsonLd([
      { "@type": "Article", name: "Piranesi (novel)", author: { name: "Encyclopedia editors" } },
    ])!;
    expect(detailsForType("article", article).author).toBe("Encyclopedia editors");
    expect(detailsForType("book", article)).toEqual({});
    const video = structuredFromJsonLd([
      { "@type": "VideoObject", name: "Severance trailer", author: "A channel" },
    ])!;
    expect(detailsForType("video", video).creator).toBe("A channel");
    expect(detailsForType("tv_show", video)).toEqual({});
  });

  it("keeps a book's own author, and what other kinds of page share", () => {
    const book = structuredFromJsonLd([
      { "@type": "Book", name: "Dune", author: "Frank Herbert" },
    ])!;
    expect(detailsForType("book", book).author).toBe("Frank Herbert");
    const movie = structuredFromJsonLd([
      { "@type": "Movie", name: "Dune", genre: "Science fiction", datePublished: "2021-10-22" },
    ])!;
    expect(detailsForType("tv_show", movie)).toEqual({ genre: "Science fiction", year: "2021" });
  });

  it("maps places, without inventing coordinates", () => {
    const data = structuredFromJsonLd([
      {
        "@type": ["Restaurant"],
        name: "Café Lune",
        servesCuisine: "Bistro",
        telephone: "+33 1 23 45 67 89",
        url: "https://lune.example",
        address: {
          "@type": "PostalAddress",
          streetAddress: "1 Rue de la Paix",
          addressLocality: "Paris",
          postalCode: "75002",
          addressCountry: "FR",
        },
      },
    ])!;
    expect(data.type).toBe("place");
    expect(data.details).toMatchObject({
      place_category: "Bistro",
      address: expect.stringContaining("1 Rue de la Paix"),
      phone: "+33 1 23 45 67 89",
      website: "https://lune.example",
    });
    expect(data.details.latitude).toBeUndefined();
  });

  it("maps products with price and brand", () => {
    const data = structuredFromJsonLd([
      {
        "@type": "Product",
        name: "Trail Shoe",
        brand: { "@type": "Brand", name: "Peak" },
        offers: { "@type": "Offer", price: "129.00", priceCurrency: "USD" },
      },
    ])!;
    expect(data.type).toBe("product");
    expect(data.details).toMatchObject({ brand: "Peak", price: "USD 129.00" });
  });

  it("maps books, movies and how-to guides", () => {
    expect(
      structuredFromJsonLd([{ "@type": "Book", name: "Dune", author: "Frank Herbert" }])?.type,
    ).toBe("book");
    const movie = structuredFromJsonLd([
      { "@type": "Movie", name: "Heat", datePublished: "1995-12-15", genre: ["Crime", "Drama"] },
    ])!;
    expect(movie.type).toBe("movie");
    expect(movie.details).toMatchObject({ year: "1995", genre: "Crime, Drama" });
    const guide = structuredFromJsonLd([
      { "@type": "HowTo", name: "Fix a tire", step: [{ text: "Remove wheel" }, { text: "Patch" }] },
    ])!;
    expect(guide.type).toBe("guide");
    expect(guide.details.steps).toEqual(["Remove wheel", "Patch"]);
  });

  it("returns null when there's nothing useful", () => {
    expect(structuredFromJsonLd([{ "@type": "WebSite", name: "x" }])).toBeNull();
    expect(structuredFromJsonLd([])).toBeNull();
  });

  it("formats ISO durations", () => {
    expect(formatDuration("PT1H20M")).toBe("1 hr 20 min");
    expect(formatDuration("PT45M")).toBe("45 min");
    expect(formatDuration("about an hour")).toBe("about an hour");
    expect(formatDuration(42)).toBeNull();
  });
});

describe("readArticle", () => {
  const words = "Bread needs time more than it needs work, and most of that time is spent asleep. ";
  const p = `<p>${words.repeat(3)}</p>`;

  it("knows its sections and where they are, but not what every page ends with", () => {
    const page = readArticle(
      `<article><h1>Bread</h1>${p}<h2 id="dough">Dough [edit]</h2>${p}<h3>Water</h3>${p}
       <h2><a name="notes"></a>Notes on ovens</h2>${p}<h2>Notes</h2><h2>Related articles</h2><h2>See also</h2></article>`,
    );
    expect(page?.parts).toEqual([
      { title: "Dough", anchor: "dough" },
      { title: "Notes on ovens", anchor: "notes" },
    ]);
  });

  it("finds the way to a heading by the section it opens, and says a formula once", () => {
    const math = `<math alttext="d_{k}"><semantics><mi>d</mi><mi>k</mi><annotation encoding="application/x-tex">d_{k}</annotation></semantics></math>`;
    const page = readArticle(
      `<article><section id="S1" class="x"><h2><span>1 </span>Introduction</h2>${p}${p}</section>
       <section id="S2"><h2>2 Background</h2><p>Queries and keys have ${math} dimensions each, and no more than that.</p></section></article>`,
    );
    expect(page?.parts).toEqual([
      { title: "1 Introduction", anchor: "S1" },
      { title: "2 Background", anchor: "S2" },
    ]);
    expect(page?.text).toContain("have d k dimensions");
    expect(page?.text).not.toContain("d_{k}");
  });

  it("takes the next size of headings when there's only one of the first", () => {
    const page = readArticle(`<h2>Bread</h2>${p}<h3>Dough</h3>${p}<h3>Oven</h3>${p}`);
    expect(page?.parts.map(({ title }) => title)).toEqual(["Bread", "Dough", "Oven"]);
  });

  it("reads old pages that only have line breaks", () => {
    const page = readArticle(
      `<body><table><tr><td><font size=2>July 2023<br><br>${words.repeat(3)}<br /><br />${words.repeat(3)}</font></td></tr></table></body>`,
    );
    expect(page?.text.split("\n\n")).toEqual([words.repeat(3).trim(), words.repeat(3).trim()]);
  });
});

describe("objectAfter", () => {
  it("finds an object in a script, whatever its texts contain", () => {
    const data = { a: 'a } and a \\" quote', b: { c: 1 } };
    const page = `<script>var data = ${JSON.stringify(data)};var x = {};</script>`;
    expect(objectAfter(page, "var data =")).toEqual(data);
    expect(objectAfter(page, "var missing =")).toBeNull();
    expect(objectAfter("var data = {", "var data =")).toBeNull();
  });
});
