# classroom-calendar

A Claude plugin that keeps a family from missing school dates. Teachers post
newsletters, snack lists and concert flyers in Google Classroom; this project reads
them and proposes the dates for the family calendar.

It is being built in stages. This repository holds no family data: names, class ids,
calendar names and keys live in the user's own Claude setup, never here.

## What works today

**`school-dates` skill.** Share a flyer, newsletter, snack list or screenshot of a
class post with Claude and ask for its dates. The skill reads the whole thing, picks
out the dated items and to-dos that apply to your child, checks the calendar for
duplicates, and proposes entries for you to approve.

**Classroom reader probe.** [`probe/`](probe/) is a short Google Apps Script you run
once to find out whether your Google account can read the class's posts and download
their attachments. See [`probe/README.md`](probe/README.md).

## What is planned

1. A small Apps Script bridge in the parent's own Google account: a private,
   read-only endpoint for one class's posts and attachments. The Google sign-in
   never leaves Google.
2. A reader that opens each attachment and extracts candidate dates, run in a
   session that has no access to mail, calendars or anything else.
3. Calendar proposals written by the parent's own Claude session, for approval.

The reader is built only if the probe reports `GO`.

## Install

```
claude plugin marketplace add vasquja/google-classroom-plugin
claude plugin install classroom-calendar@classroom-calendar
```

On claude.ai, add this repository as a plugin marketplace under
**Customize > Plugins** and enable `classroom-calendar`.

## Develop

```
node tests/probe.test.mjs                       # probe logic against a fake Classroom and Drive
claude plugin validate .                         # marketplace file
claude plugin validate plugins/classroom-calendar   # plugin manifest and skills
```
