# Job Tracker

A browser extension that saves the job post you are reading, and a dashboard that follows each application from saved to offer.

| Part                 | Built with                                            |
| -------------------- | ----------------------------------------------------- |
| `apps/extension`     | WXT, React, Tailwind (Manifest V3)                    |
| `apps/web`           | Vite, React, Tailwind                                 |
| `apps/api`           | Node 24, Fastify, PostgreSQL                          |
| `packages/contracts` | Zod schemas, API client and theme shared by all three |

Everything is strict TypeScript.

## Run it

You need Node 24 and Docker.

```sh
npm install
npm run setup       # writes a private .env and turns on the pre-commit secret check
npm run dev         # starts the database, updates its tables, then runs everything
```

1. Open <http://localhost:5173> and create an account.
2. In Chrome, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick `apps/extension/.output/chrome-mv3-dev`.
3. On the dashboard choose **Browser extension**, get a code, and type it into the extension.
4. Open any job post and click the extension.

On WSL, that folder is at `\\wsl.localhost\<distro>\home\<you>\...` in the Windows folder picker.

If `npm run dev` says it cannot find or connect to Docker, start Docker Desktop and run it again.

## Check it

```sh
npm run typecheck
npm run lint
npm test                # API against a real, temporary database, and page reading
npm run test:e2e        # dashboard and extension in Chromium
npm run check:secrets   # no secrets in the files Git would include
npm run build && npm run check:bundles   # no server secrets in the public files
```

The first `test:e2e` needs `npx playwright install chromium`.

The browser test opens the popup in a tab, because a test cannot click the toolbar button. Check that click by hand before a release.

## How secrets are kept

- **Nothing secret is in the repository.** `npm run setup` makes a random database password in `.env`, which Git ignores and only you can read. A pre-commit hook and CI both scan for secrets.
- **Nothing secret is in the extension or dashboard.** Anyone can read those files, so they hold only public addresses. `check:bundles` fails if a server secret gets in. Any future third-party API key belongs in `apps/api`.
- **The extension has its own token**, given in exchange for a code that works once and expires in 10 minutes. It can add jobs and cannot read, change or delete them. The dashboard can revoke it at any time.
- **The database holds no usable credentials.** Passwords are hashed with scrypt; sessions, tokens, codes and reset links are stored as SHA-256 hashes.
- **The session cookie** is `HttpOnly` and `SameSite=Strict`, and changes are accepted only from the dashboard's own address.
- **Logs** never contain request bodies, cookies or tokens. The one exception is on your own computer, where reset emails are printed in the terminal.

## Extension permissions

| Permission             | Why                                                                              |
| ---------------------- | -------------------------------------------------------------------------------- |
| `activeTab`            | Reads the current page, only after you click the extension                       |
| `scripting`            | Runs the small function that reads the job details                               |
| `storage`              | Remembers that this browser is connected                                         |
| Access to the API only | Sends the job to your board. There is no access to other sites in the background |

## Deploying

### Free, on Render and Neon

[`render.yaml`](render.yaml) runs the app on Render's free plan, with the database on Neon's free plan. The app sleeps after 15 minutes without visitors and takes about a minute to wake. To keep it awake, change `plan` to a paid one.

1. In [Neon](https://neon.com), create a project in the region nearest to Frankfurt and copy its connection string. Change `sslmode=require` to `sslmode=verify-full`, so the app always checks it is talking to Neon. The string contains the database password, so paste it only into Render.
2. In [Render](https://dashboard.render.com), choose **New**, then **Blueprint**, and pick this repository. Check the region first: it cannot be changed later. Paste the connection string when asked for `DATABASE_URL`.
3. When the deploy finishes, open the service's address and add `/api/health`. It should answer `{"ok":true}`. Then copy `INVITE_CODE` from the service's **Environment** page and use it to create your account.
4. Set `TRUST_PROXY` to the value below. Without it, everyone shares one limit of 10 sign-in attempts a minute. The first two ranges are Render's own proxies, and the rest are Cloudflare's ([IPv4](https://www.cloudflare.com/ips-v4), [IPv6](https://www.cloudflare.com/ips-v6)), which can change.

   ```text
   10.0.0.0/8,127.0.0.0/8,173.245.48.0/20,103.21.244.0/22,103.22.200.0/22,103.31.4.0/22,141.101.64.0/18,108.162.192.0/18,190.93.240.0/20,188.114.96.0/20,197.234.240.0/22,198.41.128.0/17,162.158.0.0/15,104.16.0.0/13,104.24.0.0/14,172.64.0.0/13,131.0.72.0/22,2400:cb00::/32,2606:4700::/32,2803:f800::/32,2405:b500::/32,2405:8100::/32,2a06:98c0::/29,2c0f:f248::/32
   ```

   To check it, open `/api/me?check=1` on the live site and search Render's logs for `check=1`. `remoteAddress` should be your own public address. If it is another proxy's, add that proxy's range.

5. Turn on password reset, as described in the next section.
6. Build the extension with the same address: `API_URL=https://... APP_URL=https://... npm run zip -w @job-tracker/extension`.

After that, each merge to `main` is deployed once CI passes, and new migrations run before the new version starts. For a custom domain, set `APP_ORIGIN` to it.

### Password reset emails

These are sent from a Gmail account, up to 100 a day, by a small script that you own. People see that account's address. The script may send email and cannot read any.

1. Make a secret with `openssl rand -hex 24`.
2. Signed in to that Gmail account, open [script.google.com](https://script.google.com), make a new project and replace its code with [`scripts/gmail.gs`](scripts/gmail.gs). Save it.
3. In **Project Settings**, under **Script Properties**, add `MAIL_SECRET` with the secret.
4. Choose **Deploy**, **New deployment**, then the type **Web app**. Set **Execute as** to yourself and **Who has access** to **Anyone**, then deploy and allow it to send email. Google may warn that the app is unverified: that is this script. Everyone can reach its address, and only a request with the secret sends anything.
5. On the service's **Environment** page, set `GMAIL_SCRIPT_URL` to the web app's address, which ends in `/exec`, and `GMAIL_SCRIPT_SECRET` to the secret. Set both together, or the app will not start.
6. Ask for a reset with an account that uses a different address, and check that the email arrives.

To send from another account, repeat this there and change the two settings. Without them, a public site says that resets are not set up, and in development the email is printed in the terminal.

### Anywhere else

Build with your public address, then run the API with the dashboard's folder:

```sh
API_URL=https://jobs.example.com APP_URL=https://jobs.example.com npm run build
WEB_ROOT=apps/web/dist npm start -w @job-tracker/api
```

Put these in the host's secret settings, not in a file:

| Setting        | Value                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL` | The address of the PostgreSQL database                                                                                                                       |
| `APP_ORIGIN`   | The public address. Use HTTPS: the cookie is then marked `Secure`                                                                                            |
| `HOST`         | `0.0.0.0` if the host sends requests from outside the machine                                                                                                |
| `INVITE_CODE`  | At least 16 characters. People need it to sign up, and an HTTPS address will not start without it                                                            |
| `TRUST_PROXY`  | Address ranges of the host's proxies, such as `10.0.0.0/8`. Without it, everyone shares one rate limit. Never trust every address, or people can fake theirs |

Make an invite code with `openssl rand -hex 12`. Changing it stops new sign-ups with the old one and leaves existing accounts alone.

People can delete their account under **Account**. The privacy policy is at `/privacy.html`: read it before you publish, and change it whenever the data you keep changes.
