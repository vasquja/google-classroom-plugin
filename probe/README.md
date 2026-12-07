# Classroom reader probe

An optional one-time check, about 20 minutes at a computer. It answers whether the
Google account that is enrolled in a class may read that class's posts, and download
their attachments, through Google's programming interfaces at all: whether the
school lets an outside account in, where the teachers post, and whether the
attachments can be downloaded.

Nothing in this project depends on it any more. It was written for a design in
which a script like this one would fetch posts for Claude. As we read Google's
[terms for AI tools](https://workspace.google.com/terms/ai-tools), they rule that
design out; Google's developer pages say the terms take effect on 1 February 2027.
The plugin now reads the class through Google's own connectors; see
[`docs/google-connectors.md`](../docs/google-connectors.md). Run the probe only if
you want an early answer about the school's side, for example while you wait for
Google's preview.

Run it by hand, once, and read the report yourself with the table below. A script
that a person starts is not an AI tool reaching Google, as we read Google's terms.
A script that Claude starts, or that you run again and again so that Claude can
read the class, is the design those terms rule out. Do not connect Claude or any
other AI tool to a script like this.

The probe only reads. It changes nothing and sends nothing outside Google. The one thing
it writes is its report, to the execution log of your own Apps Script project.

## Before you start

- Use the Google account that joined the class. If you have several Google accounts,
  open a private browser window and sign in with only that one.
- If that account uses Google's Advanced Protection Program, the run may be
  refused: Google says scripts that ask for data such as documents "may be blocked"
  for those accounts. If it is, note the wording; that is a result too.

## Steps

1. Go to <https://script.google.com> and choose **New project**. Click the name
   **Untitled project** at the top and rename it to `classroom-probe`.
2. In the left sidebar next to **Services**, click **+**. Choose **Google Classroom
   API** and click **Add**. Do the same again for **Drive API**. If Google asks you
   to accept terms of service for Google APIs or Google Cloud, accept them: the
   script cannot call Classroom or Drive otherwise.
3. Click the gear icon, **Project Settings**, and tick **Show "appsscript.json"
   manifest file in editor**.
4. Back in the **Editor**, open `appsscript.json` and replace everything in it with
   the contents of [`appsscript.json`](appsscript.json) from this folder.
5. Open `Code.gs` and replace everything in it with the contents of
   [`Code.gs`](Code.gs) from this folder. Save.
6. In the toolbar, pick the function **probe** and click **Run**.
7. Google asks for permission the first time:
   - In the box **Authorization required**, click **Review permissions**.
   - Choose the account.
   - On "Google hasn't verified this app", click **Advanced**, then
     **Go to classroom-probe (unsafe)**. The app is your own script; the warning
     appears for every personal script that asks for Classroom or Drive access.
   - Read the list. It has six entries, worded roughly like this:
     - View your Google Classroom classes
     - View announcements in Google Classroom
     - See all classwork materials for your Google Classroom classes
     - View your course work and grades in Google Classroom
     - See and download all your Google Drive files
     - Connect to an external service

     The first five only read. The last one is how the script reaches Google
     Drive; it contacts nothing else. Tick **Select all**, or every box, if boxes
     are shown, then **Continue** or **Allow**. With a box left unticked the
     run stops and Google asks again.
8. When the run ends, read the **Execution log** from the line
   `----- copy from here -----` to the line `----- to here -----`; the table below
   explains it. If you want help reading it, set `SHOW_TEXT` to `false` at the top
   of `Code.gs`, run again, and paste that part of the log into your own Claude
   session. The report names your class and carries Google ids for the class, its
   posts, its files and the people who posted, so never put it in an issue, a pull
   request or anywhere else public.

If Google shows **"This app is blocked"** with no Advanced link, or anything else
that does not match these steps, note the exact wording. That is a result too.

## If something goes wrong

- **The permission window opens again, or the log stops after a `SCOPES` or `NEXT`
  line.** A box was left unticked. Tick every box, continue, and click **Run** again
  if the run does not restart by itself. If Google does not ask again, or the
  verdict ends in `CAUTION`, remove `classroom-probe` at
  <https://myaccount.google.com/connections> and run again.
- **A line says an API "has not been used in project ... or it is disabled".**
  Google needs a minute or two after step 2. Wait two minutes and click **Run**
  again. If it still says so, repeat step 2.
- **The log is awkward to select.** Click **Executions** in the left sidebar and
  open the newest run; it shows the same lines.

## Reading the report

The line that starts with `RESULT` is the verdict.

| `RESULT` | Meaning |
| --- | --- |
| `GO` | Posts are readable and attachments download through Google's ordinary interfaces. The school lets an outside account in. Google's connectors add rules of their own; see Known limits in the setup guide. |
| `GO, with gaps` | Posts are readable; some attachments did not download, or one kind of post could not be listed. The `GET` and `LIST` lines say which and why. |
| `PARTIAL` | Posts are readable, attachments are not (or there were none to test). Posts can still be listed with links to open by hand. |
| `UNCLEAR` | The class is visible but no posts were found in it. |
| `NO-GO` | The class list or the posts could not be read, or no class is visible. The `CLASSES` or `LIST` lines give Google's reason. |
| `STOPPED` | A permission was not granted, so nothing was tested. See "If something goes wrong". |
| `ERROR` | The probe itself failed. Send the whole log. |

Other lines worth a look:

- `POST` lines show where the teachers post (announcement, material or coursework)
  and whether a post's content is in its text or only in its attachments. At most
  120 `POST` and `ATTACH` lines are printed; every post is still counted in
  `SUMMARY`.
- `SUMMARY file types` shows what the attachments are: PDFs, photos, Google Docs.
- `SUMMARY posters` lists the Google user ids that posted.
- `SUMMARY report lines above this one` is the number of lines the report had up to
  that point. If your copy has fewer, part of it was cut off.

The report includes the class name, the first 60 characters of each post and the
attachment titles. Set `SHOW_TEXT` to `false` at the top of `Code.gs` to leave post
text out.

## Afterwards

The script keeps its permission until you remove it, and the project keeps the log
of the run for some days. To remove both, delete the project at script.google.com,
then open <https://myaccount.google.com/connections> (your Google Account's
third-party apps and services), choose `classroom-probe`, and select **See
details**, then **Remove access**.

Delete the copied report too, and any conversation you pasted it into. Google's
terms for AI tools say that data fetched by a tool like this may not be kept once
its access is removed, and may not be used to train AI models.
