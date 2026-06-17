# Loop Spec

A loop is a Markdown file stored at:

```text
<project>/.claude/loops/<loop-name>.md
```

The filename and route name must use lowercase letters, numbers, and hyphens.

## Format

```markdown
# loop: nightly-check
cadence: nightly 02:00
runtime: launchd
risk: read-only
model: sonnet
allowed_tools: Read,Grep,Glob,Bash(npm test:*)
timeout_s: 900

TASK: Run the project health checks and summarize anything that needs attention.
may do: Read files, run tests, and write a TRIAGE.md entry.
never: Never push, deploy, edit secrets, or touch production data.
```

## Header Fields

| Field | Meaning |
| --- | --- |
| `cadence` | Human-readable schedule, parsed by Orrery |
| `runtime` | `launchd`, `schedule`, `github-actions`, or `interactive` |
| `risk` | `read-only`, `draft-local`, or `draft-pr` |
| `model` | Claude model preference |
| `allowed_tools` | Extra tool grants, narrowed again by the runner |
| `timeout_s` | Intended run timeout in seconds |

## Body Sections

| Section | Meaning |
| --- | --- |
| `TASK:` | The actual job |
| `may do:` | Explicit allowed behavior |
| `never:` | Hard boundaries and project-specific danger zones |

## Safety Notes

The runner always grants only a small baseline tool set, then passes through a narrow set of safe read/check shell commands from `allowed_tools`.

Generated specs should be reviewed before they are run or scheduled. A good spec says what success looks like and names anything it must not touch.

## Launch Preflight

Before a loop can be installed or loaded as an automatic schedule, Orrery checks:

- The latest one-time check for that loop succeeded.
- The spec has at least one `may do:` item.
- The spec has at least one `never:` item.

The preflight dialog separates read permissions, write permissions, and never-list boundaries so the schedule launch is understandable before it becomes automatic.
