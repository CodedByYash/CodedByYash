#!/usr/bin/env node
/**
 * Generates assets/github-analysis-{light,dark}.svg from public repository data.
 *
 * Usage:
 *   node scripts/generate-stats.mjs                 # fetch from the GitHub API
 *   node scripts/generate-stats.mjs --input f.json  # use a saved API response
 *
 * Environment:
 *   GH_USER       GitHub username (default: CodedByYash)
 *   GITHUB_TOKEN  optional; raises the API rate limit (provided automatically in Actions)
 *
 * No dependencies; requires Node 18+.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";

const USER = process.env.GH_USER || "CodedByYash";
const args = process.argv.slice(2);
const inputFile = args.includes("--input") ? args[args.indexOf("--input") + 1] : null;
const OUT_DIR = "assets";

const THEMES = {
  light: {
    bg: "#ffffff", border: "#d0d7de", text: "#1f2328", muted: "#59636e",
    accent: "#0969da", soft: "#8c959f", tile: "#f6f8fa", track: "#eaeef2",
  },
  dark: {
    bg: "#0d1117", border: "#30363d", text: "#e6edf3", muted: "#8b949e",
    accent: "#58a6ff", soft: "#6e7681", tile: "#161b22", track: "#21262d",
  },
};

async function fetchRepos() {
  if (inputFile) return JSON.parse(await readFile(inputFile, "utf8"));
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "profile-readme-stats" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const repos = [];
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/users/${USER}/repos?per_page=100&type=owner&page=${page}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`GitHub API responded ${res.status} for ${url}`);
    const batch = await res.json();
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos;
}

function compute(repos) {
  const own = repos.filter((r) => !r.fork);
  const now = new Date();
  const cutoff = new Date(now.getTime() - 90 * 24 * 3600 * 1000);

  const langCounts = new Map();
  for (const r of own) if (r.language) langCounts.set(r.language, (langCounts.get(r.language) || 0) + 1);
  const withLang = [...langCounts.values()].reduce((a, b) => a + b, 0);
  const languages = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([name, count]) => ({ name, count, pct: Math.round((count / withLang) * 100) }));

  const yearCounts = new Map();
  for (const r of own) {
    const y = new Date(r.created_at).getUTCFullYear();
    yearCounts.set(y, (yearCounts.get(y) || 0) + 1);
  }
  const years = [...yearCounts.keys()];
  const minY = Math.min(...years);
  const maxY = Math.max(...years);
  const perYear = [];
  for (let y = minY; y <= maxY; y++) perYear.push({ year: y, count: yearCounts.get(y) || 0 });

  return {
    updated: now.toISOString().slice(0, 10),
    total: own.length,
    recent: own.filter((r) => new Date(r.pushed_at) >= cutoff).length,
    topLanguage: languages[0] || { name: "n/a", pct: 0 },
    languages,
    perYear,
    currentYear: now.getUTCFullYear(),
  };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function render(stats, t) {
  const W = 840, H = 380;
  const font = `font-family="'Segoe UI', -apple-system, Helvetica, Arial, sans-serif"`;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">`);
  out.push(`<title id="t">GitHub activity summary for ${esc(USER)}</title>`);
  out.push(`<desc id="d">${stats.total} original repositories, ${stats.recent} updated in the last 90 days, most used language ${esc(stats.topLanguage.name)}.</desc>`);
  out.push(`<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="${t.bg}" stroke="${t.border}"/>`);
  out.push(`<text x="28" y="38" ${font} font-size="16" font-weight="600" fill="${t.text}">GitHub activity summary</text>`);
  out.push(`<text x="28" y="58" ${font} font-size="12" fill="${t.muted}">Generated from public repository data (original repositories, forks excluded). Updated ${stats.updated}.</text>`);

  const tiles = [
    { v: String(stats.total), l: "Original repositories" },
    { v: String(stats.recent), l: "Updated in the last 90 days" },
    { v: stats.topLanguage.name, l: `Primary language of ${stats.topLanguage.pct}% of repositories` },
  ];
  tiles.forEach((tile, i) => {
    const x = 28 + i * 266, y = 78;
    out.push(`<rect x="${x}" y="${y}" width="250" height="72" rx="8" fill="${t.tile}" stroke="${t.border}"/>`);
    out.push(`<text x="${x + 16}" y="${y + 33}" ${font} font-size="24" font-weight="700" fill="${t.text}">${esc(tile.v)}</text>`);
    out.push(`<text x="${x + 16}" y="${y + 56}" ${font} font-size="12" fill="${t.muted}">${esc(tile.l)}</text>`);
  });

  out.push(`<text x="28" y="188" ${font} font-size="13" font-weight="600" fill="${t.text}">Languages</text>`);
  out.push(`<text x="28" y="204" ${font} font-size="11" fill="${t.muted}">Primary language per repository</text>`);
  const max = Math.max(...stats.languages.map((l) => l.count), 1);
  stats.languages.forEach((l, i) => {
    const y = 224 + i * 22;
    const w = Math.max(4, Math.round((l.count / max) * 210));
    out.push(`<text x="28" y="${y + 11}" ${font} font-size="12" fill="${t.text}">${esc(l.name)}</text>`);
    out.push(`<rect x="130" y="${y}" width="210" height="14" rx="3" fill="${t.track}"/>`);
    out.push(`<rect x="130" y="${y}" width="${w}" height="14" rx="3" fill="${i === 0 ? t.accent : t.soft}"/>`);
    out.push(`<text x="350" y="${y + 11}" ${font} font-size="11" fill="${t.muted}">${l.count} (${l.pct}%)</text>`);
  });

  out.push(`<text x="450" y="188" ${font} font-size="13" font-weight="600" fill="${t.text}">Repositories created per year</text>`);
  out.push(`<text x="450" y="204" ${font} font-size="11" fill="${t.muted}">${stats.currentYear} is year to date</text>`);
  const base = 346, maxBar = 100;
  const maxY = Math.max(...stats.perYear.map((p) => p.count), 1);
  const slot = 362 / stats.perYear.length;
  out.push(`<line x1="450" y1="${base}" x2="812" y2="${base}" stroke="${t.border}"/>`);
  stats.perYear.forEach((p, i) => {
    const bw = Math.min(46, slot * 0.55);
    const cx = 450 + slot * i + slot / 2;
    const h = p.count === 0 ? 0 : Math.max(3, Math.round((p.count / maxY) * maxBar));
    const isLast = i === stats.perYear.length - 1;
    out.push(`<rect x="${(cx - bw / 2).toFixed(1)}" y="${base - h}" width="${bw.toFixed(1)}" height="${h}" rx="3" fill="${isLast ? t.accent : t.soft}"/>`);
    out.push(`<text x="${cx.toFixed(1)}" y="${base - h - 6}" text-anchor="middle" ${font} font-size="12" font-weight="600" fill="${t.text}">${p.count}</text>`);
    out.push(`<text x="${cx.toFixed(1)}" y="${base + 18}" text-anchor="middle" ${font} font-size="12" fill="${t.muted}">${p.year}</text>`);
  });

  out.push(`</svg>`);
  return out.join("\n") + "\n";
}

const repos = await fetchRepos();
const stats = compute(repos);
await mkdir(OUT_DIR, { recursive: true });
for (const [name, theme] of Object.entries(THEMES)) {
  await writeFile(`${OUT_DIR}/github-analysis-${name}.svg`, render(stats, theme));
}
console.log(JSON.stringify({ total: stats.total, recent: stats.recent, top: stats.topLanguage, perYear: stats.perYear }));
