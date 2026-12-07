# Connect Claude to your child's class

Google runs its own connectors (MCP servers) for Classroom and Drive. This guide
connects them to Claude for the one Google account that joined the class, so Claude
can read the class's posts and open their attachments. Allow about 30 minutes at a
computer, then a wait of a few days while Google reviews one application.

> **Status, 7 December 2026.** Written from Google's and Anthropic's documentation
> as it stood on that day. It has not yet been run end to end. Google's Classroom
> server is in Developer Preview, and Google does not say whether it admits personal
> (non-Workspace) accounts. Steps marked *unconfirmed* are the ones most likely to
> differ from what you see; note what happens there.

## Why this route

From 1 February 2027, Google's
[Workspace AI Tools Addendum](https://workspace.google.com/terms/ai-tools) requires
an AI tool that reads Google Workspace data to do so through a Google MCP server or
Google's command-line tool. Google's
[usage tiers page](https://developers.google.com/workspace/guides/quota-usage-tiers)
puts it this way: "External AI agents or similar access tools accessing Google
Workspace data must use Google Workspace MCP servers or the Google Workspace
command-line interface." A home-made script that fetches class posts for Claude is
on the wrong side of that rule, so this project does not use one.

The Drive server is generally available. The Classroom server is not: it needs
[Developer Preview Program](https://developers.google.com/workspace/preview)
membership, and Google's command-line tool has no Classroom commands. Until Google
admits your project, the plugin works from what you share with Claude yourself; see
the [README](../README.md).

## Before you start

- **Use the Google account that joined the class** for every step. If you have
  several Google accounts, open a private browser window and sign in with only that
  one. The client you create in step 1 works for the account that created it and for
  no other, and that cannot be changed later.
- **A Claude plan with custom connectors.** Google's guides name Pro, Max, Team and
  Enterprise.
- **Advanced Protection.** If that Google account is enrolled in Google's Advanced
  Protection Program, expect the Drive sign-in to be refused: Google says that with
  it "only verified third-party apps can access sensitive data", and a personal
  client is not a verified app. Check under **Security** in your Google Account.
- **Read the preview terms first** (step 3). One of them lets Google use what passes
  through a preview feature to improve it. Here that means your child's class posts
  as Claude reads them.

## 1. Create your own OAuth client

Google calls this "Quick setup for personal use". It makes a small Google Cloud
project and a sign-in client that only you can use. It needs no billing account, no
app review and no consent-screen setup.

1. Open Google's **Set up personal mode** page:
   <https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=web&isAgent=true>
   (the button of the same name in
   [Google's Classroom guide](https://developers.google.com/workspace/classroom/guides/mcp/configure-mcp-server#quick-setup)).
2. In **Select Project**, choose **Create a new project**. If Google shows a form,
   complete it. Accept Google Cloud's terms if asked.
3. Enter a **Name** for the client, for example `claude-class-reader`. Leave
   **Application type** as **Web application**.
4. Under **Authorized redirect URIs**, click **+ Add URI** and enter exactly
   `https://claude.ai/api/mcp/auth_callback`
5. Check that **Use this client for an AI-powered agent** is selected. Google's
   servers reject a client without it, with a plain "invalid token" error.
6. Tick **I agree to the Google API Services: User Data Policy.** and click
   **Continue**. On some pages the tick box reads "Terms of Service" and the button
   **Create Client**.
7. Copy the **Client ID** and **Client secret** into your password manager now.
   Google shows the full secret only in this dialog. Treat it like a password: never
   paste it into a chat, an issue or a file in a repository.
8. Note the **project number** of the project you just made. The Cloud console shows
   it on the project's dashboard and in the project picker.

## 2. Turn on the Classroom services

Personal mode setup turns on Drive for you. It does not turn on Classroom. With the
same project selected, open both links and confirm:

- Google Classroom API:
  <https://console.cloud.google.com/flows/enableapi?apiid=classroom.googleapis.com>
- Classroom MCP service:
  <https://console.cloud.google.com/flows/enableapi?apiid=classroommcp.googleapis.com>

*Unconfirmed:* the second link may refuse until Google has admitted your project
(step 3). If it does, note the message and come back to it after the confirmation
email.

If the setup page warned that "Some requested APIs could not be auto-enabled", also
open the same link with `apiid=drive.googleapis.com` and with
`apiid=drivemcp.googleapis.com`.

## 3. Ask Google for preview access

1. Read the
   [Developer Preview Program terms](https://developers.google.com/workspace/preview#dpp-terms).
   The ones that matter for a family:
   - (i) Google may contact you about the programme, including for marketing and
     research.
   - (ii) and (iv) What you build on a preview feature is for you. Do not offer it
     to other people until Google makes the feature generally available.
   - (vi) "Google may use any data submitted, stored, sent, or received using any
     Pre-GA APIs to provide, test, analyze, develop, and improve those APIs".
   - (viii) Preview features come "as is". Google's page says they usually stay in
     preview for three to six months, and they can change.
2. Open the application form linked from
   [the programme page](https://developers.google.com/workspace/preview) while
   signed in to the same account. Give that account's address and the project number
   from step 1.
3. *Unconfirmed:* the page asks for "your Google Workspace account". If yours is a
   personal Google Account, say so plainly; do not enter a Workspace domain you do
   not hold. A sentence such as this is enough: "Personal Google Account, not
   Workspace. Single-user personal-mode OAuth client, used with Claude as described
   in the Classroom MCP guide, to read a class I am enrolled in."
4. Google says the process "should be done within a couple of days". If a week
   passes with nothing, also in spam, write to the programme address on that page.

You can carry on with steps 4 to 6 while you wait. Only the Classroom connector
depends on the answer.

## 4. Add the connectors in Claude

In Claude on the web, open **Settings > Connectors** and choose **Add custom
connector**. The dialog has more than one layout: the client ID and secret are
either under **OAuth client > Use your own OAuth client** or under **Advanced
settings**.

**Drive**

| Field | Value |
| --- | --- |
| Name | `Class Drive` |
| URL | `https://drivemcp.googleapis.com/mcp/v1` |
| Authentication | **Sign in now** |
| OAuth client | **Use your own OAuth client**, then the ID and secret from step 1 |

If your Claude account already has Google's Drive connector signed in to a
different Google account, that address is taken: Claude accepts an address only
once. Use `https://drivemcp.googleapis.com/mcp/v1self` instead. It is
[Google's second Drive address](https://developers.google.com/workspace/drive/api/reference/mcp),
with the same read tools and fewer write tools. *Unconfirmed* that Claude accepts it
next to the first.

**Classroom**

| Field | Value |
| --- | --- |
| Name | `Classroom` |
| URL | `https://classroommcp.googleapis.com/mcp/v1` |
| Authentication | **Sign in now** |
| OAuth client | **Use your own OAuth client**, the same ID and secret |

Click **Add**, then **Connect**. Until Google has admitted your project, this
connector can connect and still show no tools. That is expected; reconnect it after
the confirmation email.

Choose **Sign in now**, not "when needed". Google's servers answer an unsigned
request without an error, so a connector that has never signed in can look connected
and be empty.

## 5. On Google's permission screen

1. Choose the account that joined the class. Any other account is refused, because
   the client is yours alone.
2. Google lists what Claude asks for, each with a tick box. Claude asks for
   everything the server offers, which includes permission to create and change
   things. Tick only what reading needs:
   - **Classroom:** viewing your classes, viewing announcements, viewing course
     work. Viewing topics is harmless. Leave the rest unticked: anything that says
     manage, create, edit or delete, and also rosters, guardians and email
     addresses.
   - **Drive:** only the line for seeing and downloading your Drive files. This is
     what lets Claude open a teacher's attachment. Know that it covers every file
     that account can open, not only class files.
3. Write down the lines Google showed, and which you ticked. *Unconfirmed:* that
   the Drive tools work with the view permission alone. One Google page says its
   read commands also need the per-file permission ("only the specific Google Drive
   files you use with this app"). If Drive reads fail, connect again and add that
   one.

You can review or remove what you granted at
<https://myaccount.google.com/connections>.

## 6. Block the tools you do not want used

On each connector's page in Claude, under **Tool permissions**:

- Set every tool that creates, updates, copies, shares, trashes or uploads to
  **Blocked**. Both servers list such tools even when you granted no permission for
  them.
- Set the read tools to **Always allow**: on Classroom `list_courses`,
  `list_announcement_summaries`, `get_announcements`, `list_course_work_summaries`,
  `get_course_work` and `list_topics`; on Drive `get_file_metadata`,
  `read_file_content`, `download_file_content`, `search_files` and
  `list_recent_files`.

## 7. Check it

Start a new conversation and ask Claude to run the connection check for the class
(the `connection-check` skill of this plugin). It lists what it could read and what
it could not, and says what to do next.

Then check that the sign-in lasts. Google warns that a web client signs you out
"about every hour" unless the app asks for long-lived access; whether Claude does is
*unconfirmed*. Ask for the check again after 90 minutes, and again the next morning.
If Claude asks you to reconnect each time, the route cannot run unattended yet.

## Known limits

- **Files the owner locked down.** If a teacher or the school switched off
  download, print and copy for a file, Google's rule is that "AI agents cannot
  access it", although you can still open it in a browser. See
  [Drive file eligibility](https://developers.google.com/workspace/drive/api/guides/drive-mcp-server-file-eligibility).
- **Approval prompts.** Google's Drive server can ask for your approval before it
  reads a file that someone else owns; the Classroom server never does. An approval
  you save lasts 90 days. A run with nobody watching cannot answer a prompt. For
  personal accounts the prompt may never appear; *unconfirmed* for class files.
- **What a "read" returns.** Google hands Claude a text version of a PDF or photo.
  Tables and calendar grids can come out scrambled. The reader skill says so instead
  of guessing, and asks you for a screenshot.
- **Edits.** The Classroom tools give a post's publish date and nothing about later
  edits, so a changed post is found only by comparing it with what was read before.
- **Scheduled runs.** A run in Claude's cloud is marked successful even when a
  connector was missing from it. Whatever schedules the reader must report a failed
  read itself.
- **Preview.** Google may change or withdraw the Classroom server.

## If Google says no

The plugin still works from what reaches you another way: the notification emails
Classroom sends for each post, and a screenshot or file you share with Claude. With
the Drive connector alone, Claude can also read an attachment whose Drive link you
paste. None of that reads Classroom through an interface Google has not offered.

## Removing everything

1. In Claude, remove both connectors.
2. At <https://myaccount.google.com/connections>, remove access for your client.
3. In the Google Cloud console, delete the client, or shut down the project.
4. Delete what was saved from the class through the connectors. Google's addendum
   says data obtained through such a tool must not be kept after you disconnect it.
   See [safeguards](safeguards.md) for what this plugin keeps, which is very little.
