import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  fetchAndWriteContributions,
  hasCalendarDataChanged,
  parseContributionsHtml,
} from '../src/contributions.mjs';

function buildSyntheticContributionsHtml(entries) {
  const rows = Array.from({ length: 7 }, () => []);
  const tooltips = [];

  entries.forEach((entry, idx) => {
    const weekday = new Date(`${entry.date}T00:00:00Z`).getUTCDay();
    const id = `contribution-day-component-${weekday}-${idx}`;
    rows[weekday].push(
      `<td tabindex="0" data-date="${entry.date}" id="${id}" data-level="${entry.level}" role="gridcell"></td>`,
    );
    const label =
      entry.count === 0
        ? `No contributions on ${entry.date}.`
        : entry.count === 1
          ? `1 contribution on ${entry.date}.`
          : `${entry.count.toLocaleString('en-US')} contributions on ${entry.date}.`;
    tooltips.push(`<tool-tip for="${id}">${label}</tool-tip>`);
  });

  return `<table><tbody>${rows.map((cells) => `<tr>${cells.join('')}</tr>`).join('')}</tbody></table>${tooltips.join('')}`;
}

function generateDailySeries(startDate, daysCount, overrides = {}) {
  const start = new Date(`${startDate}T00:00:00Z`);
  return Array.from({ length: daysCount }, (_, offset) => {
    const current = new Date(start);
    current.setUTCDate(start.getUTCDate() + offset);
    const date = current.toISOString().slice(0, 10);
    const custom = overrides[date];
    return {
      date,
      count: custom?.count ?? 0,
      level: custom?.level ?? 0,
    };
  });
}

describe('parseContributionsHtml', () => {
  it('parses weekday-ordered GitHub HTML into Schema v1 JSON with UTC second-precision lastUpdated', () => {
    const series = generateDailySeries('2025-12-07', 365, {
      '2025-12-07': { count: 1, level: 1 },
      '2026-06-15': { count: 12, level: 3 },
      '2026-12-06': { count: 1024, level: 4 },
    });
    const html = buildSyntheticContributionsHtml(series);

    const calendar = parseContributionsHtml(html, 'HungNth', '2026-12-06T00:10:42.987Z');

    assert.equal(calendar.schemaVersion, 1);
    assert.equal(calendar.username, 'HungNth');
    assert.equal(calendar.profileUrl, 'https://github.com/HungNth');
    assert.equal(calendar.lastUpdated, '2026-12-06T00:10:42Z');
    assert.equal(calendar.rangeStart, '2025-12-07');
    assert.equal(calendar.rangeEnd, '2026-12-06');
    assert.equal(calendar.totalContributions, 1037);
    assert.equal(calendar.days.length, 365);
    assert.deepEqual(calendar.days[0], { date: '2025-12-07', count: 1, level: 1 });
    assert.deepEqual(calendar.days.at(-1), { date: '2026-12-06', count: 1024, level: 4 });
  });

  it('rejects malformed HTML, missing tooltips, and incomplete series', () => {
    const tooFewDays = generateDailySeries('2026-11-01', 10);
    assert.throws(() =>
      parseContributionsHtml(
        buildSyntheticContributionsHtml(tooFewDays),
        'HungNth',
        '2026-12-06T00:10:00Z',
      ),
    );
    assert.throws(() =>
      parseContributionsHtml('<div>error</div>', 'HungNth', '2026-12-06T00:10:00Z'),
    );
    assert.throws(() =>
      parseContributionsHtml(
        '<table><tr><td data-date="2026-12-06" id="c1" data-level="1"></td></tr></table>',
        'HungNth',
        '2026-12-06T00:10:00Z',
      ),
    );
  });
});

describe('fetchAndWriteContributions', () => {
  const tempDirs = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  function createTempOutputPath() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-contrib-repo-'));
    tempDirs.push(dir);
    return path.join(dir, 'github-contributions.json');
  }

  it('writes on first run, skips unchanged data, rewrites when data changes, and preserves existing file on HTTP error', async () => {
    const outputPath = createTempOutputPath();
    const initialSeries = generateDailySeries('2025-12-05', 365, {
      '2026-12-04': { count: 6, level: 3 },
    });
    const initialHtml = buildSyntheticContributionsHtml(initialSeries);

    const first = await fetchAndWriteContributions({
      username: 'HungNth',
      outputPath,
      now: new Date('2026-12-04T00:10:00Z'),
      fetchFn: async () => new Response(initialHtml, { status: 200 }),
    });

    assert.equal(first.written, true);
    assert.equal(first.calendar.lastUpdated, '2026-12-04T00:10:00Z');
    assert.equal(fs.existsSync(outputPath), true);

    // Same contribution counts at a later timestamp -> skip rewrite
    const unchanged = await fetchAndWriteContributions({
      username: 'HungNth',
      outputPath,
      now: new Date('2026-12-04T06:10:00Z'),
      fetchFn: async () => new Response(initialHtml, { status: 200 }),
    });

    assert.equal(unchanged.written, false);
    assert.equal(
      JSON.parse(fs.readFileSync(outputPath, 'utf8')).lastUpdated,
      '2026-12-04T00:10:00Z',
    );
    assert.equal(hasCalendarDataChanged(first.calendar, unchanged.calendar), false);

    // Changed counts -> rewrite file
    const nextSeries = generateDailySeries('2025-12-05', 365, {
      '2026-12-04': { count: 10, level: 4 },
    });
    const updated = await fetchAndWriteContributions({
      username: 'HungNth',
      outputPath,
      now: new Date('2026-12-05T00:10:00Z'),
      fetchFn: async () => new Response(buildSyntheticContributionsHtml(nextSeries), { status: 200 }),
    });

    assert.equal(updated.written, true);
    const saved = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
    assert.equal(saved.totalContributions, 10);
    assert.equal(saved.lastUpdated, '2026-12-05T00:10:00Z');

    // HTTP failure -> throws and keeps prior snapshot intact
    await assert.rejects(() =>
      fetchAndWriteContributions({
        username: 'HungNth',
        outputPath,
        now: new Date('2026-12-06T00:10:00Z'),
        fetchFn: async () => new Response('Unavailable', { status: 503 }),
      }),
    );

    const preserved = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
    assert.equal(preserved.totalContributions, 10);
    assert.equal(preserved.lastUpdated, '2026-12-05T00:10:00Z');
  });
});
