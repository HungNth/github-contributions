import fs from 'node:fs';
import path from 'node:path';

export const SCHEMA_VERSION = 1;
export const MIN_CALENDAR_DAYS = 360;

function formatUtcSeconds(input) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid timestamp: ${String(input)}`);
  }
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function parseTooltipCount(label) {
  const trimmed = label.trim();
  if (/^No contributions\b/i.test(trimmed)) {
    return 0;
  }
  const match = /^([\d,]+)\s+contributions?\b/i.exec(trimmed);
  if (!match) {
    throw new Error(`Unrecognized contribution tooltip text: "${trimmed}"`);
  }
  return Number.parseInt(match[1].replaceAll(',', ''), 10);
}

function parseLevel(raw) {
  const value = Number.parseInt(raw, 10);
  if (value === 0 || value === 1 || value === 2 || value === 3 || value === 4) {
    return value;
  }
  throw new Error(`Invalid contribution level: "${raw}"`);
}

function extractAttr(attrs, name) {
  const pattern = new RegExp(`\\b${name}=["']([^"']+)["']`, 'i');
  return pattern.exec(attrs)?.[1] ?? null;
}

/** Parses GitHub's public contributions HTML fragment into Schema v1 JSON. */
export function parseContributionsHtml(html, username, updatedAtIso) {
  if (typeof html !== 'string') {
    throw new Error('Contributions HTML must be a string');
  }
  if (typeof username !== 'string' || username.trim().length === 0) {
    throw new Error('GitHub username must be a non-empty string');
  }

  const normalizedUser = username.trim();
  const lastUpdated = formatUtcSeconds(updatedAtIso);

  const tooltipCounts = new Map();
  const tooltipPattern = /<tool-tip\b([^>]*)>([\s\S]*?)<\/tool-tip>/gi;
  for (const match of html.matchAll(tooltipPattern)) {
    const targetId = extractAttr(match[1], 'for');
    if (targetId) {
      tooltipCounts.set(targetId, parseTooltipCount(match[2]));
    }
  }

  const days = [];
  const cellPattern = /<td\b([^>]*)>/gi;
  for (const match of html.matchAll(cellPattern)) {
    const attrs = match[1];
    const date = extractAttr(attrs, 'data-date');
    const id = extractAttr(attrs, 'id');
    const levelRaw = extractAttr(attrs, 'data-level');
    if (!date || !id || levelRaw === null) {
      continue;
    }

    const count = tooltipCounts.get(id);
    if (count === undefined) {
      throw new Error(`Missing contribution tooltip for cell "${id}" (${date})`);
    }

    days.push({
      date,
      count,
      level: parseLevel(levelRaw),
    });
  }

  if (days.length < MIN_CALENDAR_DAYS) {
    throw new Error(
      `Expected at least ${MIN_CALENDAR_DAYS} contribution days for ${normalizedUser}, received ${days.length}`,
    );
  }

  days.sort((a, b) => a.date.localeCompare(b.date));

  const totalContributions = days.reduce((sum, day) => sum + day.count, 0);

  return {
    schemaVersion: SCHEMA_VERSION,
    username: normalizedUser,
    profileUrl: `https://github.com/${normalizedUser}`,
    lastUpdated,
    rangeStart: days[0].date,
    rangeEnd: days[days.length - 1].date,
    totalContributions,
    days,
  };
}

/** Compares contribution data while ignoring `lastUpdated` so unchanged runs skip noisy commits. */
export function hasCalendarDataChanged(previous, next) {
  if (!previous || typeof previous !== 'object') {
    return true;
  }
  if (
    previous.schemaVersion !== next.schemaVersion ||
    previous.username !== next.username ||
    previous.profileUrl !== next.profileUrl ||
    previous.rangeStart !== next.rangeStart ||
    previous.rangeEnd !== next.rangeEnd ||
    previous.totalContributions !== next.totalContributions
  ) {
    return true;
  }
  if (!Array.isArray(previous.days) || previous.days.length !== next.days.length) {
    return true;
  }
  for (let i = 0; i < next.days.length; i++) {
    const prevDay = previous.days[i];
    const nextDay = next.days[i];
    if (
      !prevDay ||
      prevDay.date !== nextDay.date ||
      prevDay.count !== nextDay.count ||
      prevDay.level !== nextDay.level
    ) {
      return true;
    }
  }
  return false;
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, filePath);
}

function readExistingJson(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

export async function fetchAndWriteContributions({
  username = 'HungNth',
  outputPath = 'github-contributions.json',
  now = new Date(),
  fetchFn = fetch,
} = {}) {
  const response = await fetchFn(`https://github.com/users/${username}/contributions`, {
    headers: {
      'User-Agent': 'github-contributions-snapshot-bot',
      Accept: 'text/html',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`GitHub contributions request failed with HTTP ${response.status}`);
  }

  const html = await response.text();
  const calendar = parseContributionsHtml(html, username, now);
  const existing = readExistingJson(outputPath);

  if (!hasCalendarDataChanged(existing, calendar)) {
    return { written: false, calendar: existing };
  }

  writeJsonAtomic(outputPath, calendar);
  return { written: true, calendar };
}
