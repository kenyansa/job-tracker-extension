# Chrome Web Store listing

Everything to paste into the [developer dashboard](https://chrome.google.com/webstore/devconsole). The images are in this folder and show made-up jobs.

## Package

Build it for the live site, then upload the ZIP from `apps/extension/.output/`. Every later upload needs a higher `version` in `apps/extension/package.json`.

```sh
API_URL=https://job-tracker-p9ps.onrender.com APP_URL=https://job-tracker-p9ps.onrender.com npm run zip -w @job-tracker/extension
```

## Store listing

**Name and summary** come from the package: "Job Tracker" and "Save the job post you are reading to your Job Tracker board."

**Description**

```text
Save the job post you are reading to your own board, then follow it from saved to offer.

Click the extension on a job post. It fills in the title, company, location, salary and link when the page gives them. Check the details, change anything you like and choose Save job.

On your board you can:
• See every application by stage: saved, applied, interview, offer or rejected
• Keep notes for interviews and follow-ups
• Search by title, company, location or notes
• Go back to the original post

Private by design:
• It reads a page only when you click it, never in the background
• Nothing is sent until you choose Save job
• No ads and no analytics
• You can delete your account and everything in it at any time

You need a Job Tracker account. New accounts currently need an invite code from the person who runs the service.
```

| Field            | Value                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------- |
| Category         | The closest to productivity or workflow                                               |
| Language         | English                                                                               |
| Store icon       | `icon-128.png`                                                                        |
| Screenshots      | `screenshot-1-save.png`, `screenshot-2-board.png`, `screenshot-3-notes.png`, in order |
| Small promo tile | `promo-440x280.png`                                                                   |
| Homepage URL     | https://job-tracker-p9ps.onrender.com                                                 |
| Support URL      | https://github.com/kenyansa/job-tracker-extension/issues                              |
| Mature content   | No                                                                                    |

## Privacy

**Single purpose**

```text
Saves the job post on the current page to the user's own Job Tracker board, so they can follow their application.
```

**Why each permission is needed**

`activeTab`

```text
Reads the job post in the current tab, only after the user clicks the extension. This avoids asking for access to all sites.
```

`scripting`

```text
Runs one small function, included in the package, in the current tab after the user clicks the extension. It reads the page's title, heading, address and job details (schema.org JobPosting) to fill in the form.
```

`storage`

```text
Keeps the key that connects this browser to the user's Job Tracker account, so they connect only once. No page content or browsing history is stored.
```

Host permission, `https://job-tracker-p9ps.onrender.com/*`

```text
This is Job Tracker's own server. The extension connects to it to link the user's account and to save a job when they choose Save job. It has no standing access to any other site.
```

**Remote code:** No. All code is in the package.

**Data collected.** The wording in the dashboard decides, so read each one before ticking it.

| Type                                | Tick | Why                                                                      |
| ----------------------------------- | ---- | ------------------------------------------------------------------------ |
| Website content                     | Yes  | The job title, company, location, salary and link the user saves         |
| Personally identifiable information | Yes  | The account's email address                                              |
| Authentication information          | Yes  | The connection code and key. The account password is used on the website |
| Web history                         | No   | Only the link of a post the user chooses to save, never what they browse |
| Everything else                     | No   | Not collected                                                            |

The dashboard then asks you to certify that data is not sold, is used only for the single purpose and is not used for lending decisions. The app works that way today. You are the one certifying it, so check it whenever the app changes.

**Privacy policy:** https://job-tracker-p9ps.onrender.com/privacy.html

## Distribution

**Unlisted**, in all regions. Anyone with the link can install it, and it does not appear in search.

## Test instructions

Make a separate account for reviewers on the live site and enter its email and password in the dashboard. **Never write them in this file**: the repository is public.

```text
PLEASE NOTE: the site sleeps after 15 minutes without use. The first load can then take about a minute. This is expected: please wait for the sign-in page to appear. If the extension is slow or shows a connection error later, open the site, wait for it to load, and try again.

1. Open https://job-tracker-p9ps.onrender.com and sign in with the account provided.
2. Click "Browser extension", then "Get a code". It lasts 10 minutes.
3. Open any public job post and click the extension.
4. Type the code and click "Connect". The job details appear.
5. Click "Save job", then "Open board" to see it.
```

## Before submitting

- [ ] Click the toolbar button on a few real job posts and save one.
- [ ] Set `TRUST_PROXY` on Render, or reviewers and everyone else share one limit of 10 sign-in attempts a minute.
- [ ] Consider a paid Render plan during review, so the site does not take a minute to wake.
- [ ] Read the privacy policy, and check that it still matches the answers above.
