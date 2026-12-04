# github-contributions

Public **GitHub Contributions Calendar** data repository for [@HungNth](https://github.com/HungNth), automatically exported daily as a static `github-contributions.json` file following **Schema v1** for reuse across multiple projects.

## Public JSON URLs

- **GitHub Raw:**

  ```text
  https://raw.githubusercontent.com/HungNth/github-contributions/main/github-contributions.json
  ```

- **jsDelivr CDN:**

  ```text
  https://cdn.jsdelivr.net/gh/HungNth/github-contributions@main/github-contributions.json
  ```

## Schema v1 Specification (`github-contributions.json`)

| Field                | Type                            | Description                                                                                                                    |
| :------------------- | :------------------------------ | :----------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`      | `1`                             | Schema version (currently fixed at `1`)                                                                                        |
| `username`           | `string`                        | GitHub username                                                                                                                |
| `profileUrl`         | `string`                        | GitHub profile URL (`https://github.com/<username>`)                                                                           |
| `lastUpdated`        | `string`                        | Latest data update timestamp in ISO-8601 UTC (`YYYY-MM-DDTHH:MM:SSZ`)                                                          |
| `rangeStart`         | `string`                        | First date in the series (`YYYY-MM-DD`)                                                                                        |
| `rangeEnd`           | `string`                        | Last date in the series (`YYYY-MM-DD`)                                                                                         |
| `totalContributions` | `number`                        | Sum of `count` across all items in `days`                                                                                      |
| `days`               | `Array<{ date, count, level }>` | List in ascending chronological order; `level` is `0 \| 1 \| 2 \| 3 \| 4` (directly compatible with `react-activity-calendar`) |

Abbreviated example:

```json
{
  "schemaVersion": 1,
  "username": "HungNth",
  "profileUrl": "https://github.com/HungNth",
  "lastUpdated": "2026-12-03T00:00:00Z",
  "rangeStart": "2025-11-30",
  "rangeEnd": "2026-12-03",
  "totalContributions": 3871,
  "days": [{ "date": "2025-11-30", "count": 0, "level": 0 }]
}
```

## Running Locally (Requires Node.js `>=22`)

No external dependencies required:

```sh
npm test
npm run refresh
```

- You can override the `GITHUB_USERNAME` or `OUTPUT_PATH` environment variables when testing with a different account or output path.
- `npm run refresh` only rewrites `github-contributions.json` when contribution data changes (ignoring changes to `lastUpdated` alone), and preserves the existing file if GitHub returns an error.

## Automated Updates via GitHub Actions

The [.github/workflows/refresh.yml](./.github/workflows/refresh.yml) workflow runs daily on schedule `cron: '10 0 * * *'` (00:10 UTC / 07:10 Vietnam time) and supports manual runs via `workflow_dispatch`. Each run executes tests with `npm test`, refreshes `github-contributions.json`, and commits and pushes only when the file changes.
