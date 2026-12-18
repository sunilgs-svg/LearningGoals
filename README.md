# LearningGoals

An offline-first study planner that turns course outlines into a daily schedule. Set working hours, import lessons, and track practice without losing edits when a connection drops.

## Try it locally

Use Node.js 26 and npm. Run these commands from the repository root.

```sh
npm ci
npm start
```

Open http://localhost:5173 and select **Load sample planner**. Try changing your working hours, scheduling a lesson and marking a task complete. No account or API keys are needed for the local demo.

## How it works

| Area | Implementation |
| --- | --- |
| Planning | React, TypeScript and Vite. The scheduler considers busy periods, priorities, deadlines and lesson duration. |
| Offline storage | IndexedDB via Dexie persists planner data. A service worker caches the application shell. |
| Hosted sync | A Worker validates records with Zod and conditionally writes revisions to Cloudflare D1. The client compares the last synced copy with local and remote changes and asks for a choice on conflicts. |
| Recovery | Up to 30 prior versions plus manual JSON export and restore. |
| Learning coach | Optional local Ollama inference for quizzes and practice plans, with template-based exercises available offline. |
| Calendar | The local server supports optional Google and Outlook integrations. Copy .env.example to .env.local to configure your own credentials. |

## Verification

Run `npm test` for the Vitest suite. Run `npm run e2e` with Chrome installed to build the Worker and exercise two isolated browser sessions using Playwright and an in-memory SQLite test database. The test covers offline reload, reconnect, conflict handling, account isolation and recovery.

## Deployment and privacy

The local demo is separate from hosted sync. The hosted Worker requires a trusted identity gateway that strips spoofed identity headers and injects the authenticated user ID. Never expose the Worker directly or deploy the test fixture. The source includes no production account, database or private planner. Use only trusted devices for offline storage.

For Sites, run npm run build:hosted and copy dist/worker.mjs to the deployment artifact at dist/server/index.js, hosting/drizzle to dist/drizzle and the target project's .openai/hosting.json to dist/.openai/hosting.json with the d1 binding set to DB. Publish owner-private. Only serve behind Sites trusted authentication which sets the user ID. Never expose the raw Worker or test identity adapter publicly. No password store or paid API key is needed.

## Personalise your plan

On Today choose **Get started**. Choose a new ambition or an existing active goal, enter a target date, and select your learning method, daily window, study days and session length. Review the five starter activities before saving. The preview checks your planner and calendar availability. If the plan cannot fit, try more days, shorter sessions or a later target. You can keep just the preferences by clearing the starter-plan checkbox. Settings → Personalise reopens the wizard. Preferences influence course imports and focus defaults.

The starter plan is a method-based template. Use Courses to add a detailed syllabus. Linking a starter plan to a current goal updates its deadline and preserves its existing tasks. Your daily window applies to the entire planner.

## Calendar and missed work

Switch between Day, Week and Month in Calendar. Drag an open task to a day to use its first free block. For touch or keyboard use, select a task, date and optional time and choose Move. If a block is occupied or outside your available hours, try another time. A manual move pins the session and preserves the deadline. Use Auto to release that pin. Habits recur by weekday and goals appear as deadlines.

Missed work is recalculated whenever the planner changes and about twice a minute while open. Unfinished lessons keep their sequence and study days. Today lists late placements for review. The scheduler leaves existing deadlines intact. Work that cannot fit requires a shorter task or more available time.

## Focus and progress

Choose a study task or independent study in Focus. Set study and break lengths, then start the timer. You can navigate elsewhere, pause, resume, save a partial session or reset it. Sessions survive reloads in the same browser. A completed focus interval logs study time and prompts you to start a break. Keep the tab open for timer alerts. Task completion is a separate checkbox.

Progress compares the last 7 or 30 days with the preceding period using recorded sessions, completion dates and habit check-ins. Study time is assigned to the date and hour the session ended. Task estimates do not count toward logged time. Historical task and habit counts reflect the items still in your planner.

## Existing integrations

Run the local server as described below. Course extraction and the background helper work independently of Google and Microsoft registration. Use a normal browser on your computer for calendar authorization.

### Automatic syllabus extraction

Open Courses and paste a public HTTPS course page under Extract a syllabus, or select Extract beside a web result. The app reads structured course data, syllabus lists and recognizable lesson headings. Check the generated JSON and schedule before importing. Page links and headings are estimates of the outline. Pages that require login or JavaScript rendering may need manual JSON. Extraction stops at 100 entries or 50 modules. A missing duration defaults to 30 minutes. Review subsection duplicates and adjust timing before import.

### Two-way calendar setup

These are optional server credentials for your own local installation. Never send secrets in a chat. Use the exact localhost address and port shown here. Keep the server local.

1. In VS Code, copy .env.example to .env.local beside package.json. Fill in only the provider you want. Keep .env.local private. Never add a VITE_ prefix. Leave unused values blank.
2. For Google, use [Google Cloud Console](https://console.cloud.google.com/). Create or select a project, enable Google Calendar API, configure Google Auth Platform consent and add your Google account as a test user if applicable. Create a Web application OAuth client with the authorized redirect URI `http://localhost:5173/lg/google/callback`. Put the client ID and secret in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. The requested scope is `https://www.googleapis.com/auth/calendar.events`. See [Google web authorization](https://developers.google.com/identity/protocols/oauth2/web-server).
3. For Outlook, open [Microsoft Entra](https://entra.microsoft.com/) and create an app registration supporting organizational and personal Microsoft accounts. Add the Web redirect URI `http://localhost:5173/lg/outlook/callback`. Add Microsoft Graph delegated Calendars.ReadWrite and offline_access permissions. Create a client secret. Put the application ID and secret **value** in OUTLOOK_CLIENT_ID and OUTLOOK_CLIENT_SECRET. Some organizations require administrator consent. See [Microsoft authorization code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow).
4. Restart with Ctrl+C and npm start. Open http://localhost:5173/ in a regular browser. Under Settings → Two-way calendars, select Connect and authorize the account. Return to Settings and choose Sync now for each provider. Start with a test account if possible. Do not also subscribe to the same account through the ICS feed.
5. Check a scheduled test task in the primary calendar. Rename or move its timed event, then select Sync now. Confirm the updated task. To resume automatic placement clear Start time in the task editor. Test a local title change and sync again.

**Sync behavior.** Sync now enables five-minute polling while the planner is open. Scheduled tasks in the next year share their titles and times. Other calendar events reserve busy time. Changes to a linked timed event take precedence over conflicting local changes. Remote deletion leaves the task intact and suppresses recreation during the connection. Local completion, a paused parent or deletion removes the matching unchanged event on sync. Meetings with attendees and recurring appointments are excluded from outbound edits. Disconnect retains calendar entries. The app uses browser-local link metadata and in-memory provider tokens. Reconnect after a server restart. Each provider uses its own primary calendar. Use a single browser tab. Reconnecting after a long absence can require manual reconciliation. The scope of calendar reads is seven days back through 366 days ahead.

### Background notifications

In Settings → Reminders choose a lead time, then Enable background alerts. Scheduled tasks and up to 30 days of habits are queued on this computer in .lg-private. The detached Node helper can keep running after you close the browser and dev server. It checks the queue every ten seconds and exits when finished. Allow notifications for the system scripting host on macOS or PowerShell on Windows. Use Disable background alerts to empty the queue. The saved job list includes titles. Do not share the hidden folder or .env.local.

The computer must be awake and logged in. Reopen the planner after a reboot or logout to restart the helper and periodically to extend the habit schedule. Alerts more than 15 minutes late are skipped. Calendar changes require the planner to be open to update the queue. No mobile push service or cloud daemon is used.


## Native apps • Sprint 11

The app bundles the React planner on iPadOS, Android and Apple Silicon Macs. A device-specific HTTPS client communicates with the same authenticated revision API. The app opens a separate in-app sign-in view without exposing a native bridge to remote pages. Sync retries when the app returns to the foreground. Conflicts preserve local edits until the user chooses a version. Use the device planner for a separate local workspace.

1. Install Node 26, run `npm ci` and configure `LG_SITE_URL` in your shell with your own private Sites HTTPS origin. The placeholder build is for compilation and device-only testing. No personal deployment or signing keys are distributed.
2. Run `npm run mobile` to generate the native entry points, bundle the planner and sync Capacitor. On macOS run `bash native/mac.sh` for a locally signed build.
3. For iPad open `ios/App/App.xcodeproj` in Xcode, select a development team and your iPad. The Actions workflow builds an unsigned simulator app only.
4. For Android use Java 21, Android SDK 35 and `cd android && ./gradlew assembleDebug`. Use a personal signing key for release builds.

The app requires the identity provider to permit embedded sign-in. The local planner remains separate. Do not commit generated deployment-specific files.
