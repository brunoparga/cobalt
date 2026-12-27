#!/usr/bin/env node
// Builds src/holdings.js: which countries rank fourth to tenth in each resource.
// The top three are left out because invading for the biggest reserves is less funny.
// Countries with only a few holdings also get the ones where they rank down to twentieth,
// and some resources go down to twentieth for every country.
//
// Run it after every change to src/resources.js. The data it reads is described in data/README.md.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resources } from '../src/resources.js';
import { POST_LIMIT, applicationsOf, countGraphemes, writePost } from '../src/post.js';

const PROJECT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(PROJECT, 'data');
const OUTPUT = join(PROJECT, 'src', 'holdings.js');

const USGS_YEAR = '2025';
const BEST_RANK = 4;
const WORST_RANK = 10;
const WORST_EXTENDED_RANK = 20;
const FEW_HOLDINGS = 5; // fewer than this
const EXTENDED_RESOURCES = new Set(['gold', 'central bank gold']);
const SMALLEST_AMOUNT = 2; // so that units are always plural

// Everyday names, with the article where a sentence needs one.
const COUNTRY_NAMES = {
  'Bahamas': 'the Bahamas',
  'Bolivia (Plurinational State of)': 'Bolivia',
  'Bosnia and Herzegovina': 'Bosnia',
  'Brunei Darussalam': 'Brunei',
  'Burma': 'Myanmar',
  'Cabo Verde': 'Cape Verde',
  'Central African Republic': 'the Central African Republic',
  'China, Hong Kong SAR': 'Hong Kong',
  'China, Macao SAR': 'Macau',
  'China, Taiwan Province of': 'Taiwan',
  'China, mainland': 'China',
  'Comoros': 'the Comoros',
  'Congo': 'Congo-Brazzaville',
  'Congo (Kinshasa)': 'DR Congo',
  'Cook Islands': 'the Cook Islands',
  "Côte d'Ivoire": 'Ivory Coast',
  'Côte d’Ivoire': 'Ivory Coast',
  "Democratic People's Republic of Korea": 'North Korea',
  'Democratic Republic of the Congo': 'DR Congo',
  'Dominican Republic': 'the Dominican Republic',
  'Faroe Islands': 'the Faroe Islands',
  'Gambia': 'the Gambia',
  'Iran (Islamic Republic of)': 'Iran',
  'Korea, North': 'North Korea',
  'Korea, Republic of': 'South Korea',
  "Lao People's Democratic Republic": 'Laos',
  'Maldives': 'the Maldives',
  'Marshall Islands': 'the Marshall Islands',
  'Micronesia (Federated States of)': 'Micronesia',
  'Netherlands': 'the Netherlands',
  'Netherlands (Kingdom of the)': 'the Netherlands',
  'Philippines': 'the Philippines',
  'Republic of Korea': 'South Korea',
  'Republic of Moldova': 'Moldova',
  'Russian Federation': 'Russia',
  'Saint Vincent and the Grenadines': 'Saint Vincent',
  'Sao Tome and Principe': 'São Tomé and Príncipe',
  'Seychelles': 'the Seychelles',
  'Solomon Islands': 'the Solomon Islands',
  'Syrian Arab Republic': 'Syria',
  'Türkiye': 'Turkey',
  'United Arab Emirates': 'the UAE',
  'United Kingdom': 'the UK',
  'United Kingdom of Great Britain and Northern Ireland': 'the UK',
  'United Republic of Tanzania': 'Tanzania',
  'United States': 'the United States',
  'United States of America': 'the United States',
  'Venezuela (Bolivarian Republic of)': 'Venezuela',
  'Viet Nam': 'Vietnam',
};

// How each unit in the data is written in a post, and the factor that gets there.
const UNITS = {
  't': ['metric tons', 1],
  'metric tons': ['metric tons', 1],
  'thousand metric tons': ['metric tons', 1e3],
  'thousand metric dry tons': ['metric tons', 1e3],
  'million metric tons': ['metric tons', 1e6],
  'kilograms': ['kilograms', 1],
  'thousands of carats': ['carats', 1e3],
  'million cubic meters': ['cubic meters', 1e6],
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character !== '"') field += character;
      else if (text[index + 1] === '"') { field += '"'; index += 1; }
      else quoted = false;
    } else if (character === '"') quoted = true;
    else if (character === ',') { row.push(field); field = ''; }
    else if (character === '\n') { rows.push([...row, field]); row = []; field = ''; }
    else if (character !== '\r') field += character;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

/** Collects { country, value, unit } entries under the key of the series they belong to. */
function addToSeries(series, key, entry) {
  if (!series.has(key)) series.set(key, []);
  series.get(key).push(entry);
}

/** Reads a data file into one object per row, keyed by column name. */
function readTable(name, encoding) {
  const [header, ...rows] = parseCsv(new TextDecoder(encoding).decode(readFileSync(join(DATA, name))));
  return rows.map((row) => Object.fromEntries(header.map((column, index) => [column, row[index]])));
}

function readUsgs() {
  const series = new Map();
  for (const row of readTable('MCS2026_Commodities_Data.csv', 'windows-1252')) {
    if (!row.Section?.startsWith('World') || row.Year !== USGS_YEAR) continue;
    if (/^(world|other)/i.test(row.Country)) continue;
    const value = Number(row.Value.replaceAll(',', ''));
    if (!(value > 0)) continue; // withheld, unavailable or none
    addToSeries(series, `${row.Commodity} | ${row.Statistics_detail}`, { country: row.Country, value, unit: row.Unit.trim() });
  }
  return series;
}

function readFao() {
  const series = new Map();
  for (const { 'Area Code': areaCode, Area: country, Item: item, Unit: unit, Value: value } of readTable('FAOSTAT_Production_2024.csv', 'utf-8')) {
    if (Number(areaCode) >= 5000 || country === 'China') continue; // regions, and China with Taiwan
    if (unit === 't' && Number(value) > 0) addToSeries(series, item, { country, value: Number(value), unit });
  }
  return series;
}

function formatAmount(value, unit) {
  if (!UNITS[unit]) throw new Error(`unknown unit: ${unit}`);
  const [label, factor] = UNITS[unit];
  const amount = Number((value * factor).toPrecision(2));
  if (amount >= 1e9) return `${amount / 1e9} billion ${label}`;
  if (amount >= 1e6) return `${amount / 1e6} million ${label}`;
  return `${amount.toLocaleString('en-US')} ${label}`;
}

function rankHoldings(resource, entries) {
  return entries
    .map((entry) => ({ ...entry, rank: 1 + entries.filter((other) => other.value > entry.value).length }))
    .filter(({ rank, value }) => rank >= BEST_RANK && rank <= WORST_EXTENDED_RANK && value >= SMALLEST_AMOUNT)
    .sort((first, second) => first.rank - second.rank)
    .map(({ country, rank, value, unit }) => ({
      country: COUNTRY_NAMES[country] ?? country,
      resource: resource.name,
      rank,
      amount: formatAmount(value, resource.unit ?? unit),
    }));
}

/** Drops ranks below WORST_RANK, except in extended resources and for countries left with few holdings. */
function keepBestHoldings(candidates) {
  const counts = new Map();
  for (const { country, rank } of candidates) {
    if (rank <= WORST_RANK) counts.set(country, (counts.get(country) ?? 0) + 1);
  }
  return candidates.filter(({ country, resource, rank }) => rank <= WORST_RANK
    || EXTENDED_RESOURCES.has(resource) || (counts.get(country) ?? 0) < FEW_HOLDINGS);
}

const usgs = readUsgs();
const fao = readFao();
const problems = [];
const candidates = [];
for (const resource of resources) {
  if (resource.holdings) {
    candidates.push(...resource.holdings.map((holding) => ({ ...holding, resource: resource.name })));
    continue;
  }
  const entries = resource.usgs ? usgs.get(resource.usgs.join(' | ')) : fao.get(resource.fao);
  if (entries) candidates.push(...rankHoldings(resource, entries));
  else problems.push(`${resource.name}: series not found in the data`);
}

const holdings = keepBestHoldings(candidates);
for (const resource of resources) {
  const own = holdings.filter((holding) => holding.resource === resource.name);
  if (!own.length) problems.push(`${resource.name}: no holdings`);
  for (const applications of applicationsOf(resource)) {
    for (const holding of own) {
      const length = countGraphemes(writePost(resource, holding, applications));
      if (length > POST_LIMIT) problems.push(`${resource.name}, ${holding.country}: ${length} characters with “${applications}”`);
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  const rows = holdings.map((holding) => `  ${JSON.stringify(holding)},`).join('\n');
  writeFileSync(OUTPUT, `// Generated by tools/build-holdings.mjs.\n\nexport const holdings = [\n${rows}\n];\n`);
  const countries = new Set(holdings.map(({ country }) => country));
  console.log(`${resources.length} resources, ${holdings.length} holdings, ${countries.size} countries`);
}
