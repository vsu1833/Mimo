/**
 * Generates high-craft editorial SVG artwork for non-photographic fixture items
 * (book covers, cinema posters, art studies, atmospheric landscapes, and UI scenes)
 * in `public/fixtures/`. Photographic fixtures are stored alongside as `.jpg`.
 *
 *   node scripts/generate-fixtures.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join(import.meta.dirname, "..", "public", "fixtures");
mkdirSync(OUT, { recursive: true });

const svg = (
  w,
  h,
  defs,
  body,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<defs>
${defs}
<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.08 0"/></filter>
</defs>
${body}
<rect width="${w}" height="${h}" filter="url(#grain)" opacity="0.7"/>
</svg>
`;

const linear = (id, stops, vertical = true) => {
  const stopTags = stops
    .map(
      ([offset, color, opacity = 1]) =>
        `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`,
    )
    .join("");
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${stopTags}</linearGradient>`;
};

const radial = (id, cx, cy, r, stops) => {
  const stopTags = stops
    .map(
      ([offset, color, opacity = 1]) =>
        `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`,
    )
    .join("");
  return `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stopTags}</radialGradient>`;
};

const assets = {
  "video-dumplings.svg": () => {
    const [w, h] = [1280, 720];
    return svg(
      w,
      h,
      `${linear("bg", [
        ["0%", "#1c1815"],
        ["100%", "#0f0d0b"],
      ])}
       ${radial("steam", "0.5", "0.45", "0.55", [
         ["0%", "#d99f5e", 0.25],
         ["100%", "#1c1815", 0],
       ])}
       ${radial("plate", "0.48", "0.48", "0.4", [
         ["0%", "#f5efe6"],
         ["82%", "#e3d6c1"],
         ["100%", "#bfa98b"],
       ])}`,
      `<rect width="${w}" height="${h}" fill="url(#bg)"/>
       <rect width="${w}" height="${h}" fill="url(#steam)"/>
       <circle cx="640" cy="390" r="275" fill="#000" opacity="0.45"/>
       <circle cx="640" cy="375" r="265" fill="url(#plate)"/>
       <circle cx="640" cy="375" r="228" fill="none" stroke="#c8b89f" stroke-width="2" opacity="0.6"/>
       <g transform="translate(640 375)">
         ${[-110, -35, 45, 115]
           .map(
             (ang, i) => `
           <g transform="rotate(${ang}) translate(0 -92)">
             <ellipse cx="0" cy="0" rx="58" ry="34" fill="#f7ebd6" stroke="#cfa46b" stroke-width="3"/>
             <path d="M-48 -2 Q0 -26 48 -2" fill="none" stroke="#d9b27c" stroke-width="3" stroke-dasharray="6 5"/>
             <ellipse cx="0" cy="14" rx="40" ry="12" fill="#b96e32" opacity="${0.55 + i * 0.08}"/>
           </g>`,
           )
           .join("")}
         <ellipse cx="0" cy="10" rx="54" ry="32" fill="#f5e7cf" stroke="#cda066" stroke-width="3"/>
         <circle cx="-18" cy="-42" r="5" fill="#5e7a43"/>
         <circle cx="28" cy="-12" r="4" fill="#5e7a43"/>
         <circle cx="-34" cy="24" r="4" fill="#b53d24"/>
       </g>
       <circle cx="1010" cy="520" r="88" fill="#181513" stroke="#3c332c" stroke-width="6"/>
       <circle cx="1010" cy="520" r="64" fill="#9c2916"/>
       <circle cx="998" cy="512" r="14" fill="#e56338" opacity="0.7"/>
       <rect x="64" y="54" width="160" height="34" rx="17" fill="#000" fill-opacity="0.55" stroke="#fff" stroke-opacity="0.16"/>
       <text x="144" y="76" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="15" font-weight="600" fill="#f7f1e8" letter-spacing="1">CHILI CRISP</text>`,
    );
  },

  "video-cabin.svg": () => {
    const [w, h] = [1280, 720];
    return svg(
      w,
      h,
      `${linear("sky", [
        ["0%", "#23303a"],
        ["55%", "#495d69"],
        ["100%", "#8ba0ab"],
      ])}
       ${linear("water", [
         ["0%", "#26333c"],
         ["100%", "#11181e"],
       ])}
       ${radial("glow", "0.62", "0.52", "0.35", [
         ["0%", "#f5c27a", 0.35],
         ["100%", "#f5c27a", 0],
       ])}`,
      `<rect width="${w}" height="${h}" fill="url(#sky)"/>
       <path d="M0 390 L220 210 L460 320 L740 160 L1020 290 L1280 190 V460 H0 Z" fill="#2c3a44" opacity="0.6"/>
       <path d="M0 420 L180 280 L390 360 L620 250 L910 350 L1140 240 L1280 310 V460 H0 Z" fill="#1d2830" opacity="0.85"/>
       <rect y="450" width="${w}" height="270" fill="url(#water)"/>
       <ellipse cx="790" cy="450" rx="340" ry="38" fill="#5e727e" opacity="0.18"/>
       <rect x="690" y="340" width="150" height="112" fill="#181716"/>
       <polygon points="670,345 765,270 860,345" fill="#101010"/>
       <rect x="742" y="368" width="46" height="54" rx="2" fill="#f7c479"/>
       <rect x="742" y="368" width="46" height="54" rx="2" fill="url(#glow)"/>
       <rect x="744" y="458" width="42" height="140" fill="#f7c479" opacity="0.16"/>
       <ellipse cx="640" cy="445" rx="680" ry="26" fill="#d9e3e8" opacity="0.18"/>`,
    );
  },

  "tutorial-sourdough.svg": () => {
    const [w, h] = [1280, 720];
    return svg(
      w,
      h,
      `${linear("table", [
        ["0%", "#2b221b"],
        ["100%", "#16110d"],
      ])}
       ${radial("crust", "0.45", "0.42", "0.55", [
         ["0%", "#f5d7a8"],
         ["48%", "#d29653"],
         ["85%", "#8e4e21"],
         ["100%", "#592c11"],
       ])}
       ${radial("flour", "0.5", "0.5", "0.5", [
         ["0%", "#f8f2e8", 0.32],
         ["100%", "#f8f2e8", 0],
       ])}`,
      `<rect width="${w}" height="${h}" fill="url(#table)"/>
       <ellipse cx="640" cy="390" rx="410" ry="255" fill="url(#flour)"/>
       <ellipse cx="640" cy="405" rx="285" ry="205" fill="#000" opacity="0.45"/>
       <ellipse cx="640" cy="380" rx="275" ry="198" fill="url(#crust)"/>
       <path d="M475 340 C560 285 730 290 820 385 C740 415 565 405 475 340 Z" fill="#f7e3bd" opacity="0.88"/>
       <path d="M485 338 C565 296 715 304 805 382" fill="none" stroke="#6c3615" stroke-width="6" stroke-linecap="round"/>
       <ellipse cx="640" cy="380" rx="260" ry="185" fill="none" stroke="#fff4e0" stroke-width="18" opacity="0.16" stroke-dasharray="14 28"/>
       <rect x="64" y="54" width="176" height="36" rx="18" fill="#000" fill-opacity="0.55" stroke="#fff" stroke-opacity="0.18"/>
       <text x="152" y="77" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" font-weight="600" fill="#f5ede2" letter-spacing="1.5">BAKING GUIDE</text>`,
    );
  },

  "tutorial-color-grade.svg": () => {
    const [w, h] = [1280, 720];
    return svg(
      w,
      h,
      `${linear("bg", [
        ["0%", "#141619"],
        ["100%", "#0a0b0d"],
      ])}
       ${linear("frame", [
         ["0%", "#233a49"],
         ["55%", "#b86b42"],
         ["100%", "#2b1d17"],
       ])}`,
      `<rect width="${w}" height="${h}" fill="url(#bg)"/>
       <rect x="110" y="64" width="1060" height="470" rx="14" fill="#181a1e" stroke="#2c2f36" stroke-width="3"/>
       <rect x="134" y="88" width="1012" height="422" rx="8" fill="url(#frame)"/>
       <circle cx="840" cy="250" r="88" fill="#f3be7a" opacity="0.85"/>
       <path d="M134 390 Q460 320 740 375 T1146 350 V510 H134 Z" fill="#1a181c" opacity="0.85"/>
       <g transform="translate(220 605)">
         ${[0, 1, 2].map((i) => `<circle cx="${i * 190}" cy="0" r="46" fill="#17191d" stroke="#343840" stroke-width="2"/><circle cx="${i * 190 + (i - 1) * 8}" cy="${i === 1 ? -6 : 6}" r="18" fill="${["#5b8aa8", "#d9925a", "#e8c47a"][i]}" opacity="0.75"/>`).join("")}
         <rect x="570" y="-34" width="370" height="68" rx="10" fill="#17191d" stroke="#343840" stroke-width="2"/>
         <path d="M600 18 Q680 -22 760 4 T910 -14" fill="none" stroke="#e8916a" stroke-width="3"/>
       </g>`,
    );
  },

  "workout-mobility.svg": () => {
    const [w, h] = [960, 1200];
    return svg(
      w,
      h,
      `${linear("wall", [
        ["0%", "#2a2723"],
        ["100%", "#171513"],
      ])}
       ${linear("sun", [
         ["0%", "#f3cfa3", 0.34],
         ["100%", "#f3cfa3", 0],
       ])}`,
      `<rect width="${w}" height="${h}" fill="url(#wall)"/>
       <polygon points="0,120 760,540 760,1200 0,1200" fill="url(#sun)"/>
       <rect x="0" y="830" width="${w}" height="370" fill="#211d1a"/>
       <rect x="180" y="895" width="600" height="68" rx="34" fill="#9a724d"/>
       <ellipse cx="480" cy="875" rx="110" ry="26" fill="#000" opacity="0.45"/>
       <path d="M430 695 C430 640 530 640 530 695" fill="none" stroke="#18181a" stroke-width="28" stroke-linecap="round"/>
       <circle cx="480" cy="790" r="88" fill="#1b1c1f" stroke="#34363c" stroke-width="4"/>
       <ellipse cx="448" cy="760" rx="22" ry="12" fill="#fff" opacity="0.12" transform="rotate(-25 448 760)"/>
       <text x="80" y="130" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22" font-weight="600" fill="#d8cfc3" letter-spacing="4">20 MIN FLOW</text>`,
    );
  },

  "workout-trail.svg": () => {
    const [w, h] = [1200, 900];
    return svg(
      w,
      h,
      `${linear("sky", [
        ["0%", "#1b2836"],
        ["60%", "#d98c5f"],
        ["100%", "#f5c792"],
      ])}
       ${linear("sea", [
         ["0%", "#284052"],
         ["100%", "#121f29"],
       ])}`,
      `<rect width="${w}" height="${h}" fill="url(#sky)"/>
       <circle cx="880" cy="340" r="64" fill="#fff1cf" opacity="0.9"/>
       <rect y="470" width="${w}" height="430" fill="url(#sea)"/>
       <path d="M0 540 L480 460 L720 620 L1200 760 V900 H0 Z" fill="#1e1b18"/>
       <path d="M180 900 Q460 720 560 545" fill="none" stroke="#9d7453" stroke-width="34" stroke-linecap="round" opacity="0.65"/>`,
    );
  },

  "event-design-salon.svg": () => {
    const [w, h] = [960, 1200];
    return svg(
      w,
      h,
      `${linear("room", [
        ["0%", "#201e1c"],
        ["100%", "#121110"],
      ])}
       ${radial("spot", "0.5", "0.28", "0.5", [
         ["0%", "#ffdfb0", 0.3],
         ["100%", "#ffdfb0", 0],
       ])}`,
      `<rect width="${w}" height="${h}" fill="url(#room)"/>
       <rect width="${w}" height="${h}" fill="url(#spot)"/>
       <rect x="260" y="180" width="440" height="540" rx="8" fill="#181614" stroke="#3a342e" stroke-width="3"/>
       <rect x="300" y="220" width="360" height="460" fill="#efe5d5"/>
       <circle cx="480" cy="430" r="118" fill="#b4532a"/>
       <rect x="360" y="450" width="240" height="160" fill="#222a24" opacity="0.9"/>
       <rect x="350" y="820" width="260" height="380" fill="#2d2722"/>
       <ellipse cx="480" cy="820" rx="130" ry="18" fill="#3f362f"/>
       <path d="M445 730 C435 770 435 815 480 818 C525 815 525 770 515 730 Z" fill="#d8cbb8"/>
       <text x="480" y="110" text-anchor="middle" font-family="Georgia, serif" font-size="36" fill="#f3ece2" letter-spacing="3">OPEN STUDIO</text>`,
    );
  },

  "event-jazz.svg": () => {
    const [w, h] = [1000, 1000];
    return svg(
      w,
      h,
      `${linear("night", [
        ["0%", "#11131a"],
        ["100%", "#1c1512"],
      ])}
       ${radial("candle", "0.5", "0.55", "0.45", [
         ["0%", "#f4a55a", 0.35],
         ["100%", "#f4a55a", 0],
       ])}`,
      `<rect width="${w}" height="${h}" fill="url(#night)"/>
       <rect width="${w}" height="${h}" fill="url(#candle)"/>
       <path d="M0 160 Q500 240 1000 140" fill="none" stroke="#453d34" stroke-width="3"/>
       ${[120, 270, 430, 590, 750, 890]
         .map((x, i) => `<circle cx="${x}" cy="${168 + Math.sin(i) * 26}" r="11" fill="#ffd996"/>`)
         .join("")}
       <ellipse cx="500" cy="630" rx="150" ry="210" fill="#7c3e20"/>
       <ellipse cx="500" cy="590" rx="125" ry="165" fill="#9a5029"/>
       <rect x="490" y="290" width="20" height="320" fill="#2c180f"/>
       <text x="500" y="905" text-anchor="middle" font-family="Georgia, serif" font-size="44" fill="#f4e6d2" letter-spacing="4">COURTYARD JAZZ</text>`,
    );
  },

  "film-orchard.svg": () => {
    const [w, h] = [900, 1350];
    return svg(
      w,
      h,
      `${linear("bg", [
        ["0%", "#e8d2ab"],
        ["55%", "#c98b55"],
        ["100%", "#2e3d28"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#bg)"/>
       <circle cx="450" cy="490" r="240" fill="#f5e3ba" opacity="0.72"/>
       <path d="M0 640 Q260 540 520 620 T900 570 V1350 H0 Z" fill="#465b35"/>
       <path d="M0 780 Q320 710 640 790 T900 740 V1350 H0 Z" fill="#273620"/>
       <circle cx="290" cy="560" r="140" fill="#3a4c2d" opacity="0.9"/>
       <circle cx="620" cy="610" r="165" fill="#2f4024" opacity="0.92"/>
       <text x="450" y="1140" text-anchor="middle" font-family="Georgia, serif" font-size="78" fill="#fbf4e6" letter-spacing="5">THE ORCHARD</text>
       <text x="450" y="1210" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22" fill="#e6dcc8" letter-spacing="6">A FILM BY CLAIRE MOREL</text>`,
    );
  },

  "series-coastal-dispatch.svg": () => {
    const [w, h] = [900, 1350];
    return svg(
      w,
      h,
      `${linear("bg", [
        ["0%", "#121820"],
        ["55%", "#243542"],
        ["100%", "#0a0e12"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#bg)"/>
       <path d="M0 620 L340 430 L520 560 L780 390 L900 480 V1350 H0 Z" fill="#172028"/>
       <rect x="0" y="880" width="${w}" height="470" fill="#0d141a"/>
       <rect x="615" y="455" width="22" height="28" fill="#f3b664"/>
       <text x="450" y="1120" text-anchor="middle" font-family="Georgia, serif" font-size="82" fill="#f1ede6" letter-spacing="6">SALT &amp; TIDE</text>
       <text x="450" y="1185" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22" fill="#9aa9b4" letter-spacing="7">SEASON TWO</text>`,
    );
  },

  "book-salt-garden.svg": () => {
    const [w, h] = [900, 1350];
    return svg(
      w,
      h,
      `${linear("cloth", [
        ["0%", "#243d36"],
        ["100%", "#162823"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#cloth)"/>
       <rect x="52" y="52" width="796" height="1246" fill="none" stroke="#d8b989" stroke-width="3" opacity="0.7"/>
       <circle cx="450" cy="640" r="190" fill="none" stroke="#d8b989" stroke-width="2.5" opacity="0.75"/>
       <path d="M450 450 Q560 640 450 830 Q340 640 450 450 Z" fill="#b4532a" opacity="0.88"/>
       <path d="M310 640 Q450 530 590 640 Q450 750 310 640 Z" fill="#d8b989" opacity="0.45"/>
       <text x="450" y="250" text-anchor="middle" font-family="Georgia, serif" font-size="78" fill="#f5ead6">The Salt</text>
       <text x="450" y="340" text-anchor="middle" font-family="Georgia, serif" font-size="78" fill="#f5ead6">Garden</text>
       <text x="450" y="1165" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28" fill="#d8b989" letter-spacing="7">INÊS DUARTE</text>`,
    );
  },

  "book-small-hours.svg": () => {
    const [w, h] = [900, 1350];
    return svg(
      w,
      h,
      `${linear("paper", [
        ["0%", "#efe5d3"],
        ["100%", "#dfd1b9"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#paper)"/>
       <circle cx="450" cy="690" r="215" fill="#23415c"/>
       <path d="M495 510 A180 180 0 1 0 495 870 A145 145 0 1 1 495 510 Z" fill="#df8252"/>
       <text x="450" y="255" text-anchor="middle" font-family="Georgia, serif" font-size="82" fill="#231c16">Small Hours</text>
       <text x="450" y="1175" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28" fill="#4b3f33" letter-spacing="8">THEO MARSH</text>`,
    );
  },

  "book-notes-light.svg": () => {
    const [w, h] = [900, 1350];
    return svg(
      w,
      h,
      `${linear("cover", [
        ["0%", "#b4532a"],
        ["100%", "#8a3918"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#cover)"/>
       <rect x="150" y="340" width="600" height="580" fill="#1b1917"/>
       <polygon points="220,380 680,440 680,880 220,820" fill="#f3e9d8" opacity="0.9"/>
       <line x1="450" y1="340" x2="450" y2="920" stroke="#1b1917" stroke-width="18"/>
       <line x1="150" y1="620" x2="750" y2="660" stroke="#1b1917" stroke-width="18"/>
       <text x="450" y="215" text-anchor="middle" font-family="Georgia, serif" font-size="76" fill="#fff4e4">Notes on Light</text>
       <text x="450" y="1165" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28" fill="#f7dec6" letter-spacing="7">ANA RIBEIRO</text>`,
    );
  },

  "image-kyoto.svg": () => {
    const [w, h] = [900, 1350];
    return svg(
      w,
      h,
      `${linear("mist", [
        ["0%", "#2d353a"],
        ["55%", "#566368"],
        ["100%", "#1e1c1a"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#mist)"/>
       <polygon points="0,420 260,340 260,1350 0,1350" fill="#211d1a"/>
       <polygon points="900,380 640,340 640,1350 900,1350" fill="#191614"/>
       <polygon points="260,1350 380,680 520,680 640,1350" fill="#2c2824"/>
       <circle cx="450" cy="480" r="140" fill="#f4cf9b" opacity="0.22"/>
       <rect x="290" y="540" width="38" height="58" rx="6" fill="#f7c87d"/>
       <rect x="572" y="560" width="34" height="52" rx="6" fill="#f7c87d" opacity="0.85"/>`,
    );
  },

  "image-study.svg": () => {
    const [w, h] = [1000, 1000];
    return svg(
      w,
      h,
      `${linear("canvas", [
        ["0%", "#1c2530"],
        ["100%", "#11161c"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#canvas)"/>
       <rect x="110" y="110" width="460" height="560" rx="16" fill="#2c5371"/>
       <circle cx="660" cy="400" r="240" fill="#d97548"/>
       <rect x="250" y="560" width="540" height="290" rx="16" fill="#e5bd6c" opacity="0.9"/>
       <circle cx="380" cy="400" r="110" fill="#f1e7d6"/>`,
    );
  },

  "article-lisbon.svg": () => {
    const [w, h] = [1200, 900];
    return svg(
      w,
      h,
      `${linear("wall", [
        ["0%", "#f1ebe0"],
        ["100%", "#dcd3c3"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#wall)"/>
       ${Array.from({ length: 6 })
         .flatMap((_, r) =>
           Array.from({ length: 8 }).map(
             (__, c) => `
           <g transform="translate(${c * 150} ${r * 150})">
             <rect width="148" height="148" fill="#f5f0e6" stroke="#cfc4b0" stroke-width="2"/>
             <circle cx="74" cy="74" r="46" fill="none" stroke="#2c5980" stroke-width="6"/>
             <path d="M74 16 L90 58 L132 74 L90 90 L74 132 L58 90 L16 74 L58 58 Z" fill="#366996" opacity="0.88"/>
           </g>`,
           ),
         )
         .join("")}`,
    );
  },

  "article-notebook.svg": () => {
    const [w, h] = [1200, 900];
    return svg(
      w,
      h,
      `${linear("wood", [
        ["0%", "#2a221b"],
        ["100%", "#17120e"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#wood)"/>
       <rect x="210" y="120" width="780" height="660" rx="18" fill="#efe6d6"/>
       <line x1="600" y1="120" x2="600" y2="780" stroke="#c8bda9" stroke-width="4"/>
       ${Array.from({ length: 11 })
         .map(
           (_, i) =>
             `<line x1="255" y1="${205 + i * 48}" x2="555" y2="${205 + i * 48}" stroke="#d5cbb8" stroke-width="2"/><line x1="645" y1="${205 + i * 48}" x2="945" y2="${205 + i * 48}" stroke="#d5cbb8" stroke-width="2"/>`,
         )
         .join("")}
       <rect x="655" y="220" width="22" height="440" rx="11" fill="#c99546" transform="rotate(14 666 440)"/>`,
    );
  },

  "place-miradouro.svg": () => {
    const [w, h] = [1200, 900];
    return svg(
      w,
      h,
      `${linear("sky", [
        ["0%", "#3b4760"],
        ["50%", "#d97a54"],
        ["100%", "#f4c283"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#sky)"/>
       <circle cx="620" cy="430" r="95" fill="#fff0c9" opacity="0.9"/>
       <rect y="540" width="${w}" height="360" fill="#4f6072" opacity="0.72"/>
       <path d="M0 640 L180 560 L340 610 L520 550 L740 620 L960 540 L1200 610 V900 H0 Z" fill="#9a4b2d"/>
       <rect y="750" width="${w}" height="150" fill="#231c18"/>`,
    );
  },

  "place-mercado.svg": () => {
    const [w, h] = [1200, 900];
    return svg(
      w,
      h,
      `${linear("hall", [
        ["0%", "#2a302d"],
        ["100%", "#171a18"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#hall)"/>
       <path d="M180 900 V360 A420 340 0 0 1 1020 360 V900" fill="#3a453f" stroke="#7d8c80" stroke-width="8"/>
       <rect x="160" y="620" width="880" height="280" fill="#473323"/>
       ${[240, 420, 600, 780]
         .map(
           (x, i) =>
             `<rect x="${x}" y="655" width="145" height="90" rx="8" fill="${["#c84b2c", "#d99a3b", "#6c8744", "#b84f5c"][i]}"/>`,
         )
         .join("")}`,
    );
  },

  "place-aurora.svg": () => {
    const [w, h] = [1200, 900];
    return svg(
      w,
      h,
      `${linear("marble", [
        ["0%", "#eae3d8"],
        ["100%", "#cfc5b4"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#marble)"/>
       <ellipse cx="600" cy="460" rx="340" ry="230" fill="#fbf7f0" stroke="#d5cab8" stroke-width="6"/>
       ${[
         [480, 410],
         [640, 390],
         [560, 510],
         [720, 495],
         [420, 505],
       ]
         .map(
           ([cx, cy]) =>
             `<circle cx="${cx}" cy="${cy}" r="66" fill="#d99f54"/><circle cx="${cx}" cy="${cy}" r="48" fill="#f2ca6b"/><ellipse cx="${cx - 12}" cy="${cy - 8}" rx="18" ry="12" fill="#6b3414" opacity="0.6"/>`,
         )
         .join("")}`,
    );
  },

  "product-lamp.svg": () => {
    const [w, h] = [1000, 1000];
    return svg(
      w,
      h,
      `${linear("bg", [
        ["0%", "#1e1a17"],
        ["100%", "#100e0c"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#bg)"/>
       <ellipse cx="440" cy="480" rx="280" ry="180" fill="#f3b65d" opacity="0.22"/>
       <ellipse cx="520" cy="805" rx="160" ry="28" fill="#9a722a"/>
       <path d="M520 795 L610 470 L450 280" fill="none" stroke="#c89a42" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
       <path d="M320 260 L540 210 L585 370 L285 405 Z" fill="#d7a84f"/>`,
    );
  },

  "product-tote.svg": () => {
    const [w, h] = [1000, 1000];
    return svg(
      w,
      h,
      `${linear("wall", [
        ["0%", "#ded8cc"],
        ["100%", "#cac2b3"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#wall)"/>
       <path d="M405 390 C405 190 595 190 595 390" fill="none" stroke="#9e8b6b" stroke-width="24" stroke-linecap="round"/>
       <path d="M275 375 H725 L755 830 H245 Z" fill="#e9e0cf" stroke="#c8bda7" stroke-width="4"/>
       <rect x="275" y="375" width="450" height="32" fill="#d6cab3"/>
       <circle cx="500" cy="590" r="46" fill="#5d6f45" opacity="0.85"/>`,
    );
  },

  "cover-profile.svg": () => {
    const [w, h] = [1600, 640];
    return svg(
      w,
      h,
      `${linear("sky", [
        ["0%", "#283446"],
        ["45%", "#c97a54"],
        ["100%", "#f1c289"],
      ])}`,
      `<rect width="${w}" height="${h}" fill="url(#sky)"/>
       <circle cx="1140" cy="240" r="88" fill="#fff0cc" opacity="0.85"/>
       <path d="M0 420 Q420 340 840 410 T1600 370 V640 H0 Z" fill="#7c4129" opacity="0.85"/>
       <path d="M0 510 Q500 440 1050 515 T1600 480 V640 H0 Z" fill="#2a1f1a"/>`,
    );
  },
};

for (const [filename, render] of Object.entries(assets)) {
  writeFileSync(join(OUT, filename), render());
}

console.log(`Generated ${Object.keys(assets).length} editorial SVG assets in public/fixtures`);
