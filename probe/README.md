# Classroom reader probe

A one-time check, about 20 minutes at a computer. It answers whether the Google
account that is enrolled in a class can read that class's posts, and download their
attachments, from Google Apps Script. Everything later in this project depends on
the answer, so run it before anything else is built.

The probe only reads. It stores nothing, changes nothing and sends nothing anywhere.
Its report is written to the execution log of your own Apps Script project.

## Before you start

- Use the Google account that joined the class. If you have several Google accounts,
  open a private browser window and sign in with only that one.
- If that account uses Google's Advanced Protection Program, stop here: Google
  blocks personal scripts that read Drive for those accounts.

## Steps

1. Go to <https://script.google.com> and choose **New project**. Name it
   `classroom-probe`.
2. In the left sidebar next to **Services**, click **+**. Choose **Google Classroom
   API** and click **Add**. Do the same again for **Drive API**.
3. Click the gear icon, **Project Settings**, and tick **Show "appsscript.json"
   manifest file in editor**.
4. Back in the **Editor**, open `appsscript.json` and replace everything in it with
   the contents of [`appsscript.json`](appsscript.json) from this folder.
5. Open `Code.gs` and replace everything in it with the contents of
   [`Code.gs`](Code.gs) from this folder. Save.
6. In the toolbar, pick the function **probe** and click **Run**.
7. Google asks for permission the first time:
   - Choose the account.
   - On "Google hasn't verified this app", click **Advanced**, then
     **Go to classroom-probe (unsafe)**. The app is your own script; the warning
     appears for every personal script that reads Drive.
   - Review the list. Every permission is read-only: see your classes, their
     announcements, materials and coursework, and see and download your Drive files.
     Tick every box if boxes are shown, then **Allow**.
8. When the run ends, copy the **Execution log** from the line
   `----- copy from here -----` to the line `----- to here -----`.

If Google shows **"This app is blocked"** with no Advanced link, or anything else
that does not match these steps, note the exact wording. That is a result too.

## Reading the report

The last line is the verdict.

| `RESULT` | Meaning |
| --- | --- |
| `GO` | Posts are readable and attachments download. The reader can be built. |
| `GO, with gaps` | Posts are readable; some attachments did not download. The `GET` lines say which and why. |
| `PARTIAL` | Posts are readable, attachments are not (or there were none to test). Posts can still be listed with links to open by hand. |
| `UNCLEAR` | The class is visible but has no posts to read. |
| `NO-GO` | The class list or the posts could not be read. The `CLASSES` or `LIST` line gives Google's reason. |

Other lines worth a look:

- `POST` lines show where the teachers post (announcement, material or coursework)
  and whether a post's content is in its text or only in its attachments.
- `SUMMARY file types` shows what the attachments are: PDFs, photos, Google Docs.
- `SUMMARY posters` lists the Google user ids that posted, which later become the
  list of trusted teachers.

The report includes the first 60 characters of each post and the attachment titles.
Set `SHOW_TEXT` to `false` at the top of `Code.gs` to leave post text out.

## Afterwards

The script keeps its permission until you remove it. To remove it, delete the
project at script.google.com and remove `classroom-probe` under
**Google Account > Security > Your connections to third-party apps and services**.
