/**
 * Generates the README art: node assets/generate.mjs
 *
 * The mark is Pi's own logo (https://pi.dev/favicon.svg) between the bars of a "vibrate" icon.
 * Colors are the logo colors of pi.dev, converted from oklch.
 */
import { writeFileSync } from "node:fs";

const CERULEAN = "#4D9ABF";
const CORAL = "#F08F88";
const CREAM = "#F1BE58";
const CALAMINE = "#83CCD2";
const INK = "#121212";
const PANEL = "#1B1B1B";
const LINE = "#333333";
const PAPER = "#F6F6F6";
const MUTED = "#A3A3A3";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'DejaVu Sans Mono',monospace";

const num = (v) => String(Math.round(v * 1e4) / 1e4);

/** An attribute that follows `[time, value]` keys in a loop of `loop` seconds. */
function track(attribute, loop, keys, { step = false, type } = {}) {
  const all = [...keys];
  if (all[0][0] > 0) all.unshift([0, all[0][1]]);
  if (all.at(-1)[0] < loop) all.push([loop, all.at(-1)[1]]);
  const tag = type ? "animateTransform" : "animate";
  return `<${tag} attributeName="${attribute}"${type ? ` type="${type}"` : ""} dur="${loop}s" repeatCount="indefinite"${
    step ? ' calcMode="discrete"' : ""
  } keyTimes="${all.map(([t]) => num(t / loop)).join(";")}" values="${all.map(([, v]) => v).join(";")}"/>`;
}

/** Wraps an animated and a still version. Readers who ask for reduced motion get the still one. */
function svg(w, h, { title, desc, render }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t d">
<title id="t">${title}</title>
<desc id="d">${desc}</desc>
<style>.still{display:none}@media(prefers-reduced-motion:reduce){.live{display:none}.still{display:inline}}text{font-family:${MONO}}</style>
<g class="live">${render(true)}</g>
<g class="still">${render(false)}</g>
</svg>
`;
}

/* ---------- mark ---------- */

/** Pi's logo, 560 units square on a 4 by 4 grid. */
const PI = `<path fill="${CORAL}" d="M420 280H280V140H0V0H420V280Z"/><path fill="${CREAM}" d="M560 560H420V280H560V560Z"/><path fill="${CERULEAN}" d="M140 560H0V140H140V280H280V420H140V560Z"/>`;

/** Rattle of a phone on a table: quick turns about the center that die out. */
function buzz(loop, starts, degrees, cx, cy) {
  const keys = [[0, `0 ${cx} ${cy}`]];
  for (const start of starts) {
    for (let i = 0; i <= 14; i++) {
      const angle = i === 14 ? 0 : (i % 2 ? -1 : 1) * degrees * (1 - i / 16);
      keys.push([start + i * 0.045, `${num(angle)} ${cx} ${cy}`]);
    }
  }
  return track("transform", loop, keys, { type: "rotate" });
}

/** Vibrate bars as in Nerd Fonts' md-vibrate: a tall inner bar and a short outer one on each side. */
function bars(live, loop, starts) {
  const out = [];
  for (const side of [-1, 1]) {
    for (const [order, offset, height] of [[0, 90, 340], [1, 200, 180]]) {
      const x = side < 0 ? -offset - 60 : 560 + offset;
      const keys = [[0, "0 0"]];
      for (const start of starts) {
        for (let i = 0; i < 3; i++) {
          const at = start + i * 0.22 + order * 0.06;
          keys.push([at, "0 0"], [at + 0.07, `${side * (26 - i * 6)} 0`], [at + 0.19, "0 0"]);
        }
      }
      const move = live ? track("transform", loop, keys.sort((a, b) => a[0] - b[0]), { type: "translate" }) : "";
      out.push(`<rect x="${x}" y="${280 - height / 2}" width="60" height="${height}" fill="${CALAMINE}">${move}</rect>`);
    }
  }
  return out.join("");
}
const mark = (live, loop = 4, starts = []) => `${bars(live, loop, starts)}<g>${PI}${live ? buzz(loop, starts, 5, 280, 280) : ""}</g>`;

/* ---------- lettering on the same kind of grid as the mark ---------- */

/** Rows from the ascender down. The baseline is under row 6. */
const GLYPHS = {
  p: ["", "", "1111", "1001", "1001", "1001", "1111", "1", "1"],
  i: ["1", "", "1", "1", "1", "1", "1"],
  "-": ["", "", "", "", "111"],
  s: ["", "", "1111", "1", "1111", "0001", "1111"],
  h: ["1", "1", "1111", "1001", "1001", "1001", "1001"],
  a: ["", "", "1111", "0001", "1111", "1001", "1111"],
  k: ["1", "1", "1001", "101", "11", "101", "1001"],
  e: ["", "", "1111", "1001", "1111", "1", "1111"],
};
function lettering(word, cell) {
  let column = 0;
  let d = "";
  for (const char of word) {
    const rows = GLYPHS[char];
    rows.forEach((row, y) => {
      for (const run of row.matchAll(/1+/g)) d += `M${(column + run.index) * cell} ${y * cell}h${run[0].length * cell}v${cell}h-${run[0].length * cell}z`;
    });
    column += Math.max(...rows.map((row) => row.length)) + 1;
  }
  return d;
}

const banner = svg(1200, 360, {
  title: "pi-shake",
  desc: "Pi's logo rattling between vibration bars, next to the name pi-shake.",
  render: (live) => `<rect width="1200" height="360" rx="20" fill="${INK}"/>
<g transform="translate(168 90) scale(.32)">${mark(live, 4, [0.7, 1.7])}</g>
<path transform="translate(530 90)" fill="${PAPER}" d="${lettering("pi-shake", 16)}"/>
<text x="530" y="277" font-size="22" fill="${MUTED}">Shake the bulk out of Pi's context.</text>
<text x="530" y="307" font-size="22" fill="${CREAM}">Every original can be read back.</text>`,
});

const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="t">
<title id="t">pi-shake logo</title>
<rect width="512" height="512" rx="96" fill="${INK}"/>
<g transform="translate(149.6 149.6) scale(.38)">${mark(false)}</g>
</svg>
`;

/* ---------- how a shake starts ---------- */

const LOOP = 11;
const RESET = 10.3;
const SEGMENTS = 30;
const LIMIT = 24;
/** Bulk rows shrink to a placeholder; conversation rows stay. */
const ROWS = [
  { who: "you", w: 210 },
  { who: "read", w: 400, bulk: true },
  { who: "bash", w: 430, bulk: true },
  { who: "pi", w: 260 },
  { who: "read", w: 370, bulk: true },
  { who: "you", w: 150 },
  { who: "bash", w: 420, bulk: true },
  { who: "bash", w: 340 },
];

function panel(live, { x, heading, sub, shakeAt, arrive, full, after, report, prompt, notes }) {
  const out = [`<rect width="570" height="560" rx="16" fill="${PANEL}" stroke="${LINE}"/>`];
  out.push(`<g transform="translate(52 34) scale(.075)">${mark(live, LOOP, [shakeAt])}</g>`);
  out.push(`<text x="124" y="50" font-size="22" font-weight="700" fill="${PAPER}">${heading}</text><text x="124" y="77" font-size="16" fill="${MUTED}">${sub}</text>`);

  // Context meter.
  const levelAt = (t) => {
    if (t >= shakeAt + 0.5) return after;
    return arrive ? Math.round(full * Math.min(1, t / (shakeAt - 0.5))) : full;
  };
  out.push(`<text x="28" y="121" font-size="15" fill="${MUTED}">context</text>`);
  for (let i = 0; i < SEGMENTS; i++) {
    const color = i >= LIMIT ? CORAL : CALAMINE;
    const on = (t) => (levelAt(t) > i ? color : LINE);
    const keys = [];
    for (let t = 0; t < RESET; t += 0.1) if (!keys.length || keys.at(-1)[1] !== on(t)) keys.push([t, on(t)]);
    keys.push([RESET, on(0)]);
    out.push(`<rect x="${108 + i * 14.5}" y="107" width="10.5" height="18" fill="${on(RESET - 0.1)}">${live && keys.length > 1 ? track("fill", LOOP, keys, { step: true }) : ""}</rect>`);
  }
  if (arrive) {
    const at = 108 + LIMIT * 14.5 - 2;
    out.push(`<path d="M${at} 101V131" stroke="${CORAL}" stroke-width="2"/><text x="${at}" y="149" text-anchor="middle" font-size="14" fill="${CORAL}">compaction threshold</text>`);
  }

  // Transcript.
  ROWS.forEach((row, i) => {
    const y = 172 + i * 31;
    const appear = arrive ? 0.2 + (i * (shakeAt - 0.9)) / ROWS.length : 0;
    const change = shakeAt + 0.25 + i * 0.05;
    const fade = live && arrive ? track("opacity", LOOP, [[0, 0], [appear, 0], [appear + 0.2, 1], [RESET - 0.3, 1], [RESET, 0]]) : "";
    const stub = 34;
    const color = row.bulk ? CERULEAN : "#5A5A5A";
    const shape = row.bulk
      ? `<rect x="92" y="${y}" width="${stub}" height="18" fill="${CREAM}">${
          live ? track("width", LOOP, [[0, row.w], [change, row.w], [change + 0.3, stub], [RESET, stub], [RESET + 0.3, row.w]]) + track("fill", LOOP, [[0, color], [change + 0.15, color], [change + 0.3, CREAM], [RESET, CREAM], [RESET + 0.15, color]]) : ""
        }</rect><text x="136" y="${y + 14}" font-size="14" fill="${CREAM}">shaken, original in recovery file${live ? track("opacity", LOOP, [[0, 0], [change + 0.35, 0], [change + 0.55, 1], [RESET - 0.2, 1], [RESET, 0]]) : ""}</text>`
      : `<rect x="92" y="${y}" width="${row.w}" height="18" fill="${i === ROWS.length - 1 ? CERULEAN : color}"/>`;
    out.push(`<g><text x="28" y="${y + 14}" font-size="15" fill="${MUTED}">${row.who}</text>${shape}${fade}</g>`);
  });

  // Prompt or status line.
  out.push(`<rect x="28" y="432" width="514" height="42" rx="6" fill="${INK}" stroke="${LINE}"/>`);
  const swap = (keys) => (live ? track("opacity", LOOP, keys, { step: true }) : "");
  if (prompt) {
    const word = "/shake";
    out.push(`<text x="44" y="459" font-size="19" fill="${MUTED}">&gt;</text>`);
    [...word].forEach((char, i) => {
      const at = 1.2 + i * 0.14;
      out.push(`<text x="${66 + i * 11.6}" y="459" font-size="19" fill="${PAPER}"${live ? "" : ' opacity="0"'}>${char}${live ? track("opacity", LOOP, [[0, 0], [at, 1], [shakeAt + 0.6, 0]], { step: true }) : ""}</text>`);
    });
  } else {
    out.push(`<text x="44" y="459" font-size="17" fill="${MUTED}"${live ? "" : ' opacity="0"'}>agent working…${swap([[0, 1], [shakeAt + 0.6, 0], [RESET, 1]])}</text>`);
  }
  out.push(`<text x="${prompt ? 66 : 44}" y="459" font-size="17" fill="${CREAM}">◇ ${report}${swap([[0, 0], [shakeAt + 0.6, 1], [RESET, 0]])}</text>`);
  notes.forEach((note, i) => out.push(`<text x="28" y="${506 + i * 25}" font-size="16" fill="${PAPER}">${note}</text>`));
  return `<g transform="translate(${x} 20)">${out.join("\n")}</g>`;
}

const triggers = svg(1200, 600, {
  title: "Two ways to start a shake",
  desc: "Left: you type /shake while the agent is idle. Right: with auto on, a shake runs when the context crosses Pi's compaction threshold. In both, old tool results become short placeholders and the conversation stays.",
  render: (live) => `<rect width="1200" height="600" rx="20" fill="${INK}"/>${panel(live, {
    x: 20,
    heading: "You run /shake",
    sub: "any time the agent is idle",
    shakeAt: 2.5,
    full: 20,
    after: 8,
    report: "~133k → ~53k tokens (80k freed, 60%)",
    prompt: true,
    notes: ["Old tool output turns into short pointers.", "The conversation and recent work stay."],
  })}${panel(live, {
    x: 610,
    heading: "Auto-shake runs it",
    sub: '"auto": true in pi-shake.json',
    shakeAt: 5,
    arrive: true,
    full: 26,
    after: 10,
    report: "~173k → ~67k tokens (106k freed, 61%)",
    notes: ["Runs before Pi would compact.", "Not enough to shake? Pi compacts as usual."],
  })}`,
});

for (const [name, content] of Object.entries({ banner, logo, triggers })) {
  writeFileSync(new URL(`${name}.svg`, import.meta.url), content);
}
