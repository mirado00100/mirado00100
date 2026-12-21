# 1. One Markdown file as the source for all profile content

- Status: accepted
- Date: 2026-12-21

## Context

The same facts about me were written in several places: an English CV, a French CV, the README, the LinkedIn text and the website. Every correction had to be made in each of them, twice when it needed a translation, and nothing showed when one was forgotten.

## Decision

`content/profile.md` is the only file written by hand. `node build/build.mjs` generates the README, everything in `cv/` and the website from it.

- Each fact appears once, with its English and French versions next to each other.
- Dates are data (`2021-03 to 2026-07`), so each output formats them and the timeline is computed from them.
- The build stops, giving the line, on anything it can't place: an unknown field, a bad date, a long text without its translation.
- The generated Markdown files are committed, because GitHub shows them directly. A test fails when one is out of date, and the site isn't published when a test fails.
- The build uses only Node.js, with no packages to install or update.

## Options considered

- **One JavaScript data file.** Strict and needs no parser, but it means editing code to change a sentence.
- **One YAML file.** Light to write, but it needs a parser library.
- **Keeping one Markdown CV per language as the source.** The simplest, but every fact still exists twice.
- **One structured Markdown file (chosen).** Plain text to edit and readable on GitHub, with the same structure as the JavaScript option.

## Consequences

- Updating anything means editing one file and running one command.
- We maintain a small parser and its tests, and the file has to follow the format described at its top.
- A short text without `|` is used in both languages, so a forgotten translation there isn't detected.
- The source file is public, comments included, so it can't hold private notes.
- Copies outside the repository, such as the LinkedIn profile, still have to be updated by hand.
