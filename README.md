# PocketBudz

A React Native budgeting app. You can use it on your own (all data stays on the phone) or with your family in **Household mode** (shared budget, synced through the PocketBudz server).

The repository has two parts:

| Folder | What it is |
|---|---|
| `/` (root) | The mobile app (React Native, Android-first) |
| `backend/` | The server for sign-in, Household mode and AI features (Fastify + Prisma + Postgres) |

**You only need the backend for sign-in, Household mode and AI features** (Quick Add, bill scanning, Ask Spending). The solo budget works without it.

---

## 1. Install the tools (one time)

| Tool | Version | Needed for |
|---|---|---|
| [Node.js](https://nodejs.org) | 22.11 or newer | Everything |
| [Android Studio](https://developer.android.com/studio) (Android SDK + an emulator) and JDK 17 | — | Running the app on Android |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | — | The backend's database |

Follow React Native's [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment) guide (pick your OS and **Android**) to install Android Studio, the SDK and JDK, and set `ANDROID_HOME`.

---

## 2. Run the app (solo mode)

```sh
git clone https://github.com/nikinsaw/pocketbudz-app.git
cd pocketbudz-app
npm install
cp .env.example .env
```

Start an Android emulator (Android Studio → Device Manager → ▶), then:

```sh
npm start          # terminal 1: Metro bundler
npm run android    # terminal 2: builds and installs the app
```

The app opens on the emulator. You can now use the solo budget. Sign-in and AI features need step 3.

> Changed `.env`? Restart Metro with `npm start -- --reset-cache` so the new values are picked up.

---

## 3. Run the backend (sign-in, Household mode, AI)

### 3a. Start the database and server

```sh
cd backend
npm install
cp .env.example .env
docker compose up -d          # starts Postgres on localhost:5432
```

Open `backend/.env` and set:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Leave as is (matches `docker-compose.yml`) |
| `JWT_SECRET` | Any 32+ random characters. Generate one: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `GOOGLE_CLIENT_ID` | Your Google **Web** client ID (see 3b) |
| `GEMINI_API_KEY` | Optional. A key from [Google AI Studio](https://aistudio.google.com/apikey). Without it, AI features show as unavailable |

Then create the tables and start the server:

```sh
npx prisma migrate dev        # creates the tables (re-run after pulling new migrations)
npm run dev                   # server on http://localhost:3000, reloads on changes
```

Check it is running: open http://localhost:3000/health → `{"status":"ok"}`.

### 3b. Set up Google sign-in (one time)

In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → **APIs & Services → Credentials**, create two OAuth client IDs in the same project:

1. **Web application** client. Copy its client ID. It goes in **both** `.env` files:
   - root `.env` → `GOOGLE_WEB_CLIENT_ID`
   - `backend/.env` → `GOOGLE_CLIENT_ID`
2. **Android** client, with package name `com.pocketbudz` and the SHA-1 of the debug key. Get the SHA-1 with:

   ```sh
   cd android
   ./gradlew signingReport      # Windows: gradlew signingReport
   ```

   Use the `SHA1` shown under `Variant: debug`. You don't copy this client's ID anywhere; it only needs to exist.

### 3c. Point the app at the backend

In the root `.env`:

```sh
GOOGLE_WEB_CLIENT_ID=<your web client ID>.apps.googleusercontent.com
API_BASE_URL=http://10.0.2.2:3000
```

- **Android emulator:** keep `http://10.0.2.2:3000` (the emulator's address for your computer).
- **Real phone on the same Wi-Fi:** use your computer's LAN IP, e.g. `http://192.168.1.20:3000`.

Restart Metro (`npm start -- --reset-cache`) and reload the app. You can now sign in with Google.

---

## Everyday commands

| Where | Command | What it does |
|---|---|---|
| root | `npm start` | Start Metro |
| root | `npm run android` | Build and run on Android |
| root | `npm test` | App tests (Jest) |
| root | `npm run lint` | Lint |
| `backend/` | `docker compose up -d` / `docker compose down` | Start / stop the database |
| `backend/` | `npm run dev` | Start the server with auto-reload |
| `backend/` | `npm test` | Backend tests (see below) |
| `backend/` | `npm run typecheck` | TypeScript check |

### Backend tests

The tests use a separate database, `pocketbudz_test`. Create it once (with Docker running), then apply the migrations to it:

```sh
cd backend
docker compose exec db createdb -U pocketbudz pocketbudz_test
DATABASE_URL=postgresql://pocketbudz:pocketbudz@localhost:5432/pocketbudz_test npx prisma migrate deploy
npm test
```

On Windows PowerShell, set the variable first: `$env:DATABASE_URL="postgresql://pocketbudz:pocketbudz@localhost:5432/pocketbudz_test"; npx prisma migrate deploy`.

---

## Troubleshooting

- **`Unable to resolve module @env`, or `.env` changes not showing up** — restart Metro with `npm start -- --reset-cache`. Also check that the root `.env` exists (`cp .env.example .env`).
- **Google sign-in fails with `DEVELOPER_ERROR`** — the Android OAuth client's SHA-1 or package name doesn't match (see 3b), or `GOOGLE_WEB_CLIENT_ID` is not the **Web** client ID.
- **Sign-in or AI says it can't reach the server** — check the backend is running (`/health`), and that `API_BASE_URL` matches your setup (emulator vs real phone). A real phone must be on the same network, and your firewall must allow port 3000.
- **Backend exits with `JWT_SECRET must be at least 32 characters`** — set `JWT_SECRET` in `backend/.env`.
- **Backend can't connect to the database** — run `docker compose up -d` in `backend/` and check that nothing else is using port 5432.
- **Android build fails** — run `cd android && ./gradlew clean`, then `npm run android` again. Check your setup against the [React Native environment guide](https://reactnative.dev/docs/set-up-your-environment).

## iOS

iOS is not set up or tested yet (Google sign-in has no iOS configuration). To try it on a Mac: `bundle install`, `cd ios && bundle exec pod install`, then `npm run ios`.

## Deploying

- Backend to Google Cloud (Cloud Run + Cloud SQL): see [backend/DEPLOY.md](backend/DEPLOY.md).
- Release builds need `API_BASE_URL` to use `https://` (Android blocks plain `http` in release builds).
