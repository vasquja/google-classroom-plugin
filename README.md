# classroom-calendar

A Claude plugin that keeps a family from missing school dates. Teachers post
newsletters, snack lists and concert flyers in Google Classroom; the aim is to read
them and propose the dates for the family calendar. Today it works only on what you
share with Claude yourself.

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

**Classroom reader probe.** [`probe/`](probe/) is a short Google Apps Script you run
once to find out whether your Google account can read the class's posts and download
their attachments. See [`probe/README.md`](probe/README.md).

## What is planned

None of this exists yet.

1. A small Apps Script bridge in the parent's own Google account: a private,
   read-only endpoint for one class's posts and attachments. The Google sign-in
   never leaves Google.
2. A reader that opens each attachment and extracts candidate dates, run in a
   session that has no access to mail, calendars or anything else.
3. Calendar proposals written by the parent's own Claude session, for approval.

The reader is built only if the probe reports `GO` or `GO, with gaps`.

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
