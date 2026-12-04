import { fetchAndWriteContributions } from '../src/contributions.mjs';

const username = process.env.GITHUB_USERNAME || 'HungNth';
const outputPath = process.env.OUTPUT_PATH || 'github-contributions.json';

const result = await fetchAndWriteContributions({ username, outputPath });

if (result.written) {
  console.log(
    `Updated ${outputPath} for ${result.calendar.username}: ${result.calendar.totalContributions} total (${result.calendar.rangeStart}..${result.calendar.rangeEnd}), lastUpdated=${result.calendar.lastUpdated}`,
  );
} else {
  console.log(
    `No contribution changes for ${result.calendar.username}; kept ${outputPath} at lastUpdated=${result.calendar.lastUpdated}`,
  );
}
