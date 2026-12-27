# Interactive website demo

The public demo is built from the same source revision as the extension. It does not maintain a second copy of the Svelte interface or autofill runtime.

## Local workflow

```sh
bun run build:web-demo
bun run preview:web-demo
```

Open `http://127.0.0.1:3100/temp-mail/`. The preview runs the built mail worker with an in-memory SQLite database and calls the real mail services. Set `BREVO_API_KEY` in the preview server's environment for sample signup and sign-in emails. Restarting the server discards local sessions. The build output is `.output/web-demo`. Set `SITE_SLUG` before both the build and tests to change this path; the same setting controls the documentation site. Use a lowercase slug containing letters, digits and single hyphens.

The build copies the current Chrome extension bundles, inserts a web-only API bootstrap, and packages a workspace with the actual popup UI next to a sample signup iframe. The bundled background handlers run in a hidden iframe. The sample page loads the built content runtime, so filling uses the same implementation as the extension. A new verification message uses the shared OTP extractor.

The local preview and hosted demo both create a temporary inbox and poll it for real messages. Signup, passwordless sample sign-in, and newsletter subscription send a verification code and magic link through Brevo to that inbox only. Newsletter confirmation lasts for the demo session. The address and sample account expire after 30 minutes. Reloading or resetting starts a new workspace. Clipboard actions stay in the demo buffer. Remote images, AI requests, WebDAV, and browser-only APIs are outside the hosted flow.

The demo uses the bundled provider and instance definitions in `src/config/providers.jsonc`. Automatic allocation tries those definitions in order. Selecting a provider limits allocation to that provider, and selecting a specific instance uses that instance. The worker keeps each inbox on the endpoint that issued it and keeps provider credentials server-side.

### Live mail bindings

Before deploying live mail, create a Cloudflare D1 database and apply `demo/server/schema.sql` to it. Bind it to the Pages production environment as `DEMO_DB`. Add `BREVO_API_KEY` and a random secret of at least 32 bytes named `DEMO_VERIFICATION_SECRET` as Pages secrets. Configure the verified Brevo sender `auth@demo.unarchive.tech`. The site build ships a Pages worker alongside the extension assets. Its API accepts requests from `https://demo.unarchive.tech` by default. For a separate test deployment, set `DEMO_ORIGIN` to its exact HTTPS origin and use separate bindings.

The server limits inbox creation and email sends per visitor and across the site. Each code expires after ten minutes and permits five verification attempts. Only the current workspace can read its inbox and verify its code. Form passwords are used for local autofill practice and are not sent to this backend.

If Guerrilla Mail returns only the message subject, the mailbox still offers the verification action after the server recognizes the sender and matches the code against that workspace's active challenge. Guerrilla Mail may show the Brevo bounce address as the sender. The action opens the same one-time link sent through Brevo and shares its expiry and single-use state with the OTP.

The sample autofill identity is defined in `demo/seed.ts`. The build never reads `scratch/`, private backups, real inbox tokens or user data. Updating extension views, dialogs, translations and content scripts automatically changes the next demo build.

## Cloudflare Pages setup

1. Create a **Direct Upload** Cloudflare Pages project with production branch `main`.
2. Add GitHub repository variables `CLOUDFLARE_PAGES_PROJECT` (project name) and `CLOUDFLARE_ACCOUNT_ID`.
   Optionally set the repository variable `SITE_SLUG` to change both sites' deployment paths (default: `temp-mail`). Add retired custom slugs to the comma-separated repository variable `SITE_PREVIOUS_SLUGS` and retain earlier entries. The built-in `1click` and `temp-mail` paths redirect automatically when they are not the current path.
3. Create a GitHub environment named `web-demo` and store `CLOUDFLARE_API_TOKEN` as an environment secret. The token needs Cloudflare Pages Edit access for the deployment account.
4. Add `demo.unarchive.tech` in the Pages project's **Custom domains** settings and complete its DNS setup.
5. Run the **Build and deploy interactive demo** workflow or push to `main`.

See [Cloudflare's CI deployment instructions](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/).

PR and main-push validation must pass for the same revision before the demo build runs. A manual demo deployment runs its own type check and audit. All runs build the extension and web artifact, verify the demo in Chromium, Firefox and WebKit, and test offline mail before deployment. Code changes on `main` update production. Pull requests from the same repository deploy to `pr-N` preview branches; fork PRs receive downloadable artifacts without access to deployment secrets. Failed builds never enter the deployment job. When `CLOUDFLARE_PAGES_PROJECT` is unset, build verification and artifacts still run and deployment is skipped.

The generated `version.json` identifies the package version and source revision. Only the artifact from the successful build job is uploaded to Cloudflare; the deploy job does not rebuild it.

## Verification

```sh
bun x playwright install chromium firefox webkit
bun run test:web-demo
```

The browser tests stub the mail API while exercising the actual content runtime and mailbox UI. They cover signup, OTP, magic links, reset, and the error shown when the real inbox cannot be allocated. Screenshots go to `audit/web-demo/`; failures retain Playwright traces.

# Offline local mail

Build the demo with `bun run build:web-demo`, then run
`DEMO_OFFLINE=1 bun scripts/serve-web-demo.ts` (PowerShell:
`$env:DEMO_OFFLINE='1'; bun scripts/serve-web-demo.ts`). Open
`http://127.0.0.1:3100/temp-mail/`, or use the configured site slug.
The server creates temporary `@local.test` inboxes and delivers signup,
login, and newsletter verification messages entirely in memory. Inbox and
session data are cleared when the server stops. This mode is confined to the
loopback development server and uses no Brevo key or provider network access.
External websites cannot deliver to these local addresses.
