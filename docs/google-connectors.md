# Connect Claude to your child's class

Google runs its own connectors (MCP servers) for Classroom and Drive. This guide
connects them to Claude for the one Google account that joined the class, so Claude
can read the class's posts and open their attachments. Allow about 30 minutes at a
computer, then a wait of a few days while Google reviews one application.

> **Status, 7 December 2026.** Written from Google's and Anthropic's documentation
> as it stood on that day. It has not yet been run end to end. Google's Classroom
> server is in Developer Preview. Google's Classroom guide says Classroom "can be
> used with consumer accounts (like gmail.com)", but its preview program page asks
> for "your Google Workspace account" and does not say whether a personal account is
> admitted. Steps marked *unconfirmed* are the ones most likely to differ from what
> you see; note what happens there.

## Why this route

Google's [Workspace AI Tools Addendum](https://workspace.google.com/terms/ai-tools)
requires an AI tool that reads Google Workspace data to do so through a Google MCP
server or Google's command-line tool. The addendum itself gives no start date.
Google's
[usage tiers page](https://developers.google.com/workspace/guides/quota-usage-tiers)
says it takes effect on 1 February 2027 and puts the rule this way: "External AI
agents or similar access tools accessing Google Workspace data must use Google
Workspace MCP servers or the Google Workspace command-line interface." As we read
it, a home-made script that fetches class posts for Claude through Google's ordinary
programming interfaces would break that rule from that date, so this project does
not use one.

The Drive server is generally available. The Classroom server is not: it needs
[Developer Preview Program](https://developers.google.com/workspace/preview)
membership, and Google's command-line tool has no Classroom commands. Until Google
admits your project, the plugin works from what you share with Claude yourself; see
the [README](../README.md).

## Before you start

- **This guide is for a personal Google Account that an adult controls** and that
  joined the class as a student. Use that account for every step. If you have
  several Google accounts, open a private browser window and sign in with only that
  one. The client you create in step 1 works for the account that created it and for
  no other, and that cannot be changed later.
- **Not for a school-issued account.** If the account that joined the class is one
  the school gave your child, stop here. Whether such an account may create a Google
  Cloud project, or let an outside app read it, is the school's decision: Google
  says project creation can be switched off there, and that users under 18 cannot
  use an outside app their administrator has not configured. Use
  [If Google says no](#if-google-says-no), or ask the school.
- **Read [safeguards](safeguards.md) first.** A post or an attachment can carry text
  written to steer an assistant. Google's guides warn that such text can "hijack
  your session", and that through these connectors an assistant "can read, modify,
  and delete data in your Google Account". Steps 5 and 6 limit that.
- **Turn off model training in Claude.** Google's addendum forbids using data read
  this way "for model training". On Free, Pro and Max plans Anthropic trains on
  chats while the training setting is on. Switch it off in Claude's privacy
  settings, for the Claude account that will use these connectors, before you
  connect.
- **A Claude plan that allows two custom connectors.** Anthropic lists custom
  connectors for Free, Pro, Max, Ultra, Team and Enterprise, but Free allows only
  one, and on Team and Enterprise an Owner has to add them.
- **Advanced Protection.** If that Google account is enrolled in Google's Advanced
  Protection Program, the sign-in may be refused. *Unconfirmed:* Google says that
  with it "only verified third-party apps can access sensitive data"; a personal
  client needs no verification, and Google does not say how it is treated. Check
  under **Security** in your Google Account. Do not leave Advanced Protection for
  this; use [If Google says no](#if-google-says-no).
- **Google's terms apply to whoever creates the client:** the Google APIs Terms of
  Service, the API Services User Data Policy (the tick box in step 1), the Workspace
  AI Tools Addendum, and the preview terms in step 3. Read them. This guide gives
  our reading of them, not legal advice.

## 1. Create your own OAuth client

Google calls this "Quick setup for personal use". It makes a small Google Cloud
project and a sign-in client that only you can use. It needs no billing account, no
app review and no consent-screen setup.

1. Open Google's **Personal mode onboarding** page:
   <https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=web&isAgent=true>
   (the **Set up personal mode** button in
   [Google's Classroom guide](https://developers.google.com/workspace/classroom/guides/mcp/configure-mcp-server#quick-setup)).
2. In **Select Project**, choose **Create a new project** if Google offers the
   choice. Google's help page says that on a first visit there is nothing to choose:
   a project named `personal-mode-app` is made when you continue. If Google asks you
   to accept Google Cloud's terms, read them; you cannot go on without accepting.
3. Enter a **Name** for the client, for example `claude-class-reader`. Leave
   **Application type** as **Web application**.
4. Under **Authorized redirect URIs**, click **+ Add URI** and enter exactly
   `https://claude.ai/api/mcp/auth_callback`
5. Check that **Use this client for an AI-powered agent** is selected. Without it
   Google's servers reject the client, with a plain "invalid token" error or with
   "The caller does not have permission".
6. Tick **I agree to the Google API Services: User Data Policy.** and click
   **Continue**. Google's own pages differ on these two labels: one calls the tick
   box "Terms of Service", another calls the button **Create Client**. Go by what
   the screen shows.
7. Copy the **Client ID** and **Client secret** into your password manager now.
   Google shows the full secret only in this dialog. Treat it like a password: never
   paste it into a chat, an issue or a file in a repository. If you lose it, add a
   new secret on the client's page in the Cloud console.
8. Note the **project number** of the project you just made. It is all digits; the
   project ID, which has letters in it, is not what Google's form asks for. Google's
   documented place for it: open the project in the Cloud console, click **More**
   (the three dots at the top right), then **Project settings**.

Google says changes to a client "may take 5 minutes to a few hours" to take effect.
If the sign-in in step 4 fails with `redirect_uri_mismatch`, check the redirect URI
character by character, then wait a little and try again.

## 2. Turn on the Classroom services

Personal mode setup turns on Drive and Google's other core Workspace services for
you. It does not turn on Classroom. With the same project selected, open both links
and confirm:

- Google Classroom API:
  <https://console.cloud.google.com/flows/enableapi?apiid=classroom.googleapis.com>
- Classroom MCP service:
  <https://console.cloud.google.com/flows/enableapi?apiid=classroommcp.googleapis.com>

*Unconfirmed:* the second link may refuse until Google has admitted your project
(step 3). If it does, note the message and come back to it after Google's final
confirmation email.

If the setup page warned that "Some requested APIs could not be auto-enabled", also
open the same link with `apiid=drive.googleapis.com` and with
`apiid=drivemcp.googleapis.com`.

## 3. Ask Google for preview access

1. Read the
   [Developer Preview Program terms](https://developers.google.com/workspace/preview#dpp-terms).
   The ones that matter for a family:
   - (i) Google may contact you about the program, including for marketing and
     research.
   - (ii) and (iv) What you build on a preview feature is for you. Google's page
     says preview features "may not be included in public applications" before
     general availability, and that you may not give people outside your own domain
     access to something built on them. This plugin ships instructions only: no
     sign-in client, no key, nothing that lets a non-member reach the preview.
     Google's page does not define "public applications", so the text does not
     settle whether publishing such instructions is allowed. If you mean to pass
     these skills on to others before the Classroom server is generally available,
     ask the program team first.
   - (vi) "Google may use any data submitted, stored, sent, or received using any
     Pre-GA APIs to provide, test, analyze, develop, and improve those APIs in
     accordance with applicable laws." Here that is what passes through the
     Classroom server: the text of the class's posts and the names of their
     attachments. The attachments themselves come through the Drive server, which is
     not a preview feature.
   - (viii) Preview features come "AS IS", with no warranty. Google's page says they
     usually stay in preview for three to six months, sometimes less, and does not
     promise that they will be released.
   - (ix) You are bound by later updates to these terms.
2. Make sure the account's address can be added to a Google Group. Google adds every
   member to one, and says that otherwise "you won't get access to some of the
   features".
3. Open the application form linked from
   [the program page](https://developers.google.com/workspace/preview) while signed
   in to the same account. Give that account's address and the project number from
   step 1.
4. The page asks for "your Google Workspace account". *Unconfirmed:* whether a
   personal Google Account is accepted; the authors of this guide have not seen the
   form. If yours is personal, say so plainly wherever the form lets you, and do not
   enter a Workspace domain you do not hold. For example: "Personal Google Account,
   not Workspace. Single-user personal-mode OAuth client, used with Claude as
   described in the Classroom MCP guide, to read a class I am enrolled in." Google
   describes the program as one "for developers to test unreleased features".
   Describe your use truthfully.
5. Google sends two messages: a notice that you were added to the program's Google
   Group, then a "final confirmation" once your project is registered. It says the
   whole process "should be done within a couple of days". If a week passes with
   nothing, also in spam, write to workspace-dpp-mod@google.com.

Joining covers every feature in the program, not Classroom alone, and members are
emailed when a feature is added. If you send Google feedback about a preview
feature, leave out names: its issue tracker is public.

You can carry on with steps 4 to 6 while you wait. Only the Classroom connector
depends on the answer.

## 4. Add the connectors in Claude

In Claude on the web, open the
[Connectors directory](https://claude.ai/customize/connectors) (Google's guides call
the place **Settings > Connectors**), select **Add**, then **Add custom connector**.
Enter the address and, if the dialog has the button, click **Continue**. The dialog
has more than one form and names things differently: **Sign in now** may read
**OAuth**, **Use your own OAuth client** may read **Your own OAuth client**, and the
client ID and secret may sit under **Advanced settings**. These settings cannot be
changed afterwards: to correct an address or a mistyped secret, remove the connector
and add it again.

**Drive**

| Field | Value |
| --- | --- |
| Name | `Class Drive` |
| URL | `https://drivemcp.googleapis.com/mcp/v1` |
| Authentication | **Sign in now** |
| OAuth client | **Use your own OAuth client**, then the ID and secret from step 1 |

*Unconfirmed:* this address is also the one behind the **Google Drive** connector in
Claude's own directory. If Claude offers that connector in place of the form, you
can use it: connect it and sign in as the account that joined the class. Your own
client is then needed for Classroom only, and the lines in step 5 may differ.

If your Claude account already has a Drive connector signed in to a different Google
account, Claude may say the address is already added. You then have three choices,
none confirmed yet:

- Add `https://drivemcp.googleapis.com/mcp/v1self` instead. It is
  [Google's fallback Drive address](https://developers.google.com/workspace/guides/mcp-server-tools),
  with 12 tools in place of 18. The three Drive tools this plugin uses are all
  there, and fewer of the write tools. Google says lists and searches on it "return
  only items accessible without approval", so a file that would need your approval
  may be refused there with no question asked. The connection check shows whether a
  teacher's file can be read.
- Disconnect the existing Drive connector and connect it again as the account that
  joined the class. Claude then no longer reaches the other account's Drive.
- Remove the existing Drive connector, then add the one in the table above.

**Classroom**

| Field | Value |
| --- | --- |
| Name | `Classroom` |
| URL | `https://classroommcp.googleapis.com/mcp/v1` |
| Authentication | **Sign in now** |
| OAuth client | **Use your own OAuth client**, the same ID and secret |

Click **Add**, then **Connect**. *Unconfirmed:* what this connector shows before
Google has admitted your project. Asked without a sign-in, Google's Classroom server
lists no tools, so an empty connector is the likely sight; a refused sign-in, or
tools that fail when called, are also possible. Note which, and reconnect after
Google's final confirmation email.

Choose **Sign in now**, not **Sign in when needed**. Google's servers answer a
request for their tool list without any sign-in, so a connector that has never
signed in can still look connected: the Drive one then lists all its tools and fails
on the first call with "The caller does not have permission", and the Classroom one
lists none.

## 5. On Google's permission screen

1. Choose the account that joined the class. Any other account is refused
   (`client_user_mismatch`), because the client is yours alone.
2. Google lists what Claude asks for, each with a tick box. Expect Claude to ask for
   everything the server offers, which includes permission to create and change
   things; that is Claude's documented rule and has not yet been seen here. If
   Google shows a shorter list, or a single permission with no tick box, write that
   down and grant nothing beyond the lines below.
   - **Classroom:** tick these four lines and no others. The wording is from
     Google's published list; go by the words if the order differs.
     - "View your Google Classroom classes"
     - "View announcements in Google Classroom"
     - "View your course work and grades in Google Classroom"
     - "View topics in Google Classroom" (the headings a teacher sorts work under;
       the classwork tools accept this permission too)

     Leave unticked every line that says manage, create, edit or delete, the line
     about "classes you teach or administer", and the lines about rosters, guardians
     and email addresses.
   - **Drive:** only "See and download all your Google Drive files". This is what
     lets Claude open a teacher's attachment. Know that it covers every file that
     account can open, not only class files.
3. Write down the lines Google showed, and which you ticked. *Unconfirmed:* that the
   Drive tools work with the view permission alone. Google's pages disagree: each
   Drive tool's reference page lists the view permission among those it accepts,
   while Google's command-line guide says the same read commands "Also requires the
   `drive.file` scope". That permission's line reads "See, edit, create, and delete
   only the specific Google Drive files you use with this app". If Drive reads fail,
   connect again and add that line, and only that one; never tick "See, edit,
   create, and delete all of your Google Drive files". It is a write permission, so
   go through step 6 again afterwards.

You can review or remove what you granted at
<https://myaccount.google.com/connections>.

## 6. Allow eight tools and block the rest

Select each connector under
[your connectors](https://claude.ai/customize/connectors/yours) and set its tool
permissions. Work from an allow-list: the eight tools named here are the only ones
the plugin calls.

- **Always allow.** Classroom: `list_courses`, `list_announcement_summaries`,
  `get_announcements`, `list_course_work_summaries`, `get_course_work`. Drive:
  `get_file_metadata`, `read_file_content`, `download_file_content`.
- **Blocked: every other tool on both connectors.** Both servers list all their
  tools, whatever you granted. The ones that matter most:
  - Drive: `create_file`, `copy_file`, `update_file`, `upload_file_revision`,
    `share_file`, `trash_file`, `add_comment_reply`, `resolve_comment_thread`, and
    `request_access`, which emails a file's owner in your name. Also
    `get_file_permissions`, which lists the email address of everyone a file is
    shared with, and `search_files` and `list_recent_files`: the skills open
    attachments by their id and never search your Drive.
  - Classroom: `create_announcement`, `create_course_work`, `update_course_work`,
    `create_topic`, `create_course_work_rubric`, and the tools that read about other
    people or marks: `get_course_roster`, `get_guardian_info`,
    `list_course_work_submissions`, `list_course_learning_goal_scores`.

Some users report that **Always allow** does not always hold. If Claude still asks,
approve these eight tools and no others.

## 7. Check it

Start a new conversation, because one that was already open may not see connectors
added since. Ask Claude to run the connection check for the class (the
`connection-check` skill of this plugin). It lists what it could read and what it
could not, and says what to do next.

If every call fails straight after a sign-in that looked successful, stop and note
the message. Users have reported this since late November 2026 for Google connectors
signed in through a client of their own; it is *unconfirmed* here. If it is what you
see, the fault is on Claude's side and nothing in your setup needs changing.

Then check that the sign-in lasts. Google warns that with a web client you are
"prompted to sign in again about every hour" unless the app asks for long-lived
access; whether Claude does is *unconfirmed*. Ask for the check again after 90
minutes, and again the next morning, and note which connector asks. If one asks you
to reconnect each time, try Google's own remedy once: remove the client's access at
<https://myaccount.google.com/connections> (this signs out both connectors) and
connect again. If it still asks, the route cannot run unattended yet.

## Known limits

- **Files the owner locked down.** If a teacher or the school switched off
  download, print and copy for a file, Google's rule is that "AI agents cannot
  access it", although you can still open it in a browser. The refusal says the file
  is "ineligible to be used in generative AI contexts". See
  [Drive file eligibility](https://developers.google.com/workspace/drive/api/guides/drive-mcp-server-file-eligibility).
- **Approval prompts.** Google's Drive server can require your approval before it
  reads a file that someone else owns; the Classroom server never does. Where Claude
  can show Google's prompt you get a question; where it cannot, the call fails with
  an error that names a missing client capability. An approval you save lasts 90
  days, and Google says you cannot view or revoke saved approvals yourself. A run
  with nobody watching cannot answer a prompt. For personal accounts the prompt may
  never appear; *unconfirmed* for class files.
- **What a "read" returns.** Google hands Claude a text version of a PDF or photo.
  Tables and calendar grids can come out scrambled, and Google says the text "may be
  incomplete for very large files". The reader skill says so instead of guessing,
  and asks you for a screenshot.
- **Edits.** The Classroom tools give a post's publish date and nothing about later
  edits, so a changed post is found only by reading it again.
- **Scheduled runs.** A run in Claude's cloud is marked successful even when a
  connector was missing from it, and some users report custom connectors missing
  from scheduled runs. Whatever schedules the reader must report a failed read
  itself. Run unattended checks in a session that has only these two connectors, as
  [safeguards](safeguards.md) explains.
- **An unused client.** Google deletes a client that has not been used for six
  months, after an email 30 days before.
- **Preview.** Google may change or withdraw the Classroom server.

## If Google says no

The plugin still works from what reaches you another way: the emails Classroom sends
when a teacher posts an assignment, a question or an announcement (if email
notifications are on for that class; Google does not list material posts or edits
among them), and a screenshot or file you share with Claude. With the Drive
connector alone, Claude can also read an attachment whose Drive link you paste. None
of that reads Classroom through an interface Google has not offered. If those emails
arrive in Gmail, let Claude read them through Google's own Gmail connector, for the
same reason.

## Removing everything

1. In Claude, remove both connectors.
2. At <https://myaccount.google.com/connections>, remove access for your client.
3. In the Google Cloud console, delete the client, or shut down the project.
4. If you joined the Developer Preview Program only for this, ask Google to remove
   your address and your project: the two request forms are under "Questions and
   Requests" on [the program page](https://developers.google.com/workspace/preview).
5. Delete what was saved from the class through the connectors. Google's addendum
   says data obtained through such a tool may not be kept after you disconnect it.
   See [safeguards](safeguards.md) for what this plugin keeps.
