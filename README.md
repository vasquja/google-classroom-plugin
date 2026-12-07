# classroom-calendar

A Claude plugin that keeps a family from missing school dates. Teachers post
newsletters, snack lists and concert flyers in Google Classroom; the aim is to read
them and propose the dates for the family calendar. Today it works on what you share
with Claude yourself. Reading the class directly waits on Google; see below.

It is being built in stages. This repository holds no family data: names, class ids,
calendar names and keys live in the user's own Claude setup, never here.

## What works today

**`school-dates` skill.** Share a flyer, newsletter, snack list or screenshot of a
class post with Claude and ask for its dates, or type `/` and pick
`classroom-calendar:school-dates`. The skill has Claude read the whole thing, pick
out the dated items and to-dos that apply to your child, and list them for you to
approve. The plugin ships no calendar connection: Claude checks for duplicates and
adds entries only in a session that already has a calendar connector, and otherwise
gives you the list to add by hand.

Tell Claude once, in your instructions or memory, your child's first name as the
school writes it, the class, teacher and grade, which calendar to use and your time
zone. Otherwise the skill asks.

## Reading the class directly

Written, and not yet run against a real class.

Google's terms for AI tools, which Google says take effect on 1 February 2027,
require an AI tool to reach Google Workspace data, Classroom and Drive included,
through Google's own MCP servers (connectors) or its command-line tool. Only the
MCP servers cover Classroom, so that is the only route this plugin takes. Google's
Drive connector is generally available. Its Classroom connector is in Developer
Preview and needs an application to Google, and Google's pages do not settle
whether a personal account is admitted. The preview has terms of its own, among
them limits on passing on what is built with it; the guide's step 3 lists them.

- [`docs/google-connectors.md`](docs/google-connectors.md) walks through the setup:
  your own Google sign-in client, the preview application, the two connectors in
  Claude, which permissions to tick, and which tools to block.
- **`connection-check` skill.** Ask Claude whether Classroom is connected. It tests
  the route step by step and prints a short report of what works.
- **`class-posts` skill.** Ask Claude what the teacher posted. It lists the posts in
  the stream and under Classwork, opens their Drive attachments, and hands what it
  read to `school-dates`. It only reads, and it reports a failed read as a failure,
  never as a quiet week.
- [`docs/safeguards.md`](docs/safeguards.md) says how class content is handled and
  what is kept: very little by the plugin, and whatever Claude's own conversation
  history holds until you delete it.

Once the connectors are set up, add two more things to your instructions: the
class's id, which the connection check prints, and the name of the Drive connector
that is signed in to the class account. Then the skills do not have to ask.

Without the Classroom connector the plugin still helps: `school-dates` works on a
screenshot or a file, and with the Drive connector alone Claude can read an
attachment whose Drive link you paste.

## What is planned

1. Run the connection check on a real class and correct the skills by what it finds.
2. An unattended check: a scheduled session that has only the two Google connectors
   reads the class, and a separate session with the calendar proposes the entries
   for approval.

## Not used: the Apps Script probe

[`probe/`](probe/) is a short Google Apps Script from an earlier design, in which a
script inside the parent's Google account would have fetched posts for Claude. As
we read Google's terms, they rule that design out from February 2027, and it was
dropped. The probe remains as an optional one-off check you run by hand; see
[`probe/README.md`](probe/README.md).

## Install

For claude.ai, the desktop and mobile apps, Cowork and cloud sessions (scheduled
ones included), add the plugin to your account: open **Customize > Plugins**, choose
**Add > Add marketplace**, enter `vasquja/google-classroom-plugin`, then open
`classroom-calendar` and choose **Add**. In chat, skills need a paid plan with
**Code execution and file creation** turned on.

For Claude Code on your own computer:

```
claude plugin marketplace add vasquja/google-classroom-plugin
claude plugin install classroom-calendar@google-classroom-plugin
```

A plugin installed with these commands stays on that computer and does not load in
cloud sessions. A plugin added to your account also reaches Claude Code wherever you
are signed in with that account, so one of the two is enough.

## Update

On claude.ai, open the marketplace under **Customize > Plugins** and choose **Check
for updates**, or turn on **Sync automatically**. In Claude Code:

```
claude plugin update classroom-calendar@google-classroom-plugin
```

Then restart Claude Code or run `/reload-plugins`.

## Develop

```
node tests/probe.test.mjs                       # probe logic against a fake Classroom and Drive
claude plugin validate .                         # marketplace file
claude plugin validate plugins/classroom-calendar   # plugin manifest and skills
```

Raise `version` in `plugins/classroom-calendar/.claude-plugin/plugin.json` with every
change to the plugin: Claude Code keeps the installed copy until that string changes.

The validator's license and icon findings apply only to a submission to Anthropic's
plugin directory.
