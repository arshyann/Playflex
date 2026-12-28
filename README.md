# PlayFlex

A static web app (HTML, CSS, vanilla JS) on Firebase Authentication and Cloud Firestore, designed for the free Spark plan. No build step. Nothing has been configured or deployed for you.

## Firebase console setup

1. Open https://console.firebase.google.com and select **playflex-a1413**.
2. **Project settings → General → Your apps**: `app.js` already holds the web config. If sign-in reports an invalid API key, copy `apiKey` again using the console’s copy button.
3. **Authentication → Get started → Sign-in method → Google → Enable**, choose a support email, save.
4. **Authentication → Settings → Authorized domains**: make sure `localhost` is listed (add it if not). Add every domain you deploy to. Do not use `127.0.0.1` unless you add it too.
5. **Firestore Database → Create database**. Pick a location (it cannot be changed later; `asia-south1` is Mumbai). Start in **production mode**.
6. **Firestore Database → Rules**: replace everything with the contents of `firestore.rules` and click **Publish**. Or run `npx firebase-tools login` then `npx firebase-tools deploy --only firestore:rules --project playflex-a1413`.
7. No composite indexes, Storage, Cloud Functions, Analytics or Blaze plan are needed. If the console log ever shows a "requires an index" link, open it.

## Run locally

    cd PlayFlex
    python3 -m http.server 5500

Open http://localhost:5500. Opening `index.html` as a file will not work.

## Deploy (free)

    npx firebase-tools deploy --project playflex-a1413

The redirect sign-in fallback is only reliable when the site and `authDomain` share an origin, because browsers partition third-party storage. If you host on Firebase Hosting and need the fallback, serve from `playflex-a1413.firebaseapp.com`, or set `authDomain` to the domain you serve from and add `https://THAT-DOMAIN/__/auth/handler` to the OAuth client's redirect URIs in Google Cloud Console.

## Test with two Google accounts (use a normal and a private window)

- [ ] Signed out shows the login screen; Google sign-in works
- [ ] New account goes through onboarding; refresh mid-way resumes at the same step
- [ ] Sign out, sign in again: goes straight to Home
- [ ] Second account cannot take the first gamertag, in any letter case
- [ ] Send, cancel, decline and accept a friend request; no duplicates
- [ ] Message both ways; refresh; send 31+ messages and load older ones
- [ ] Unread dot and notification badge appear and clear
- [ ] Block: neither side can send; unblock; re-add
- [ ] Remove a friend: composer disappears
- [ ] Settings toggles persist after refresh
- [ ] Delete a throwaway account, then confirm its documents are gone in the console
- [ ] In the Rules Playground, confirm reading another user's `users/{uid}` is denied

## Steel Dominion

The game's files all start with `sd-` and is loaded only when a battle or practice starts. `steel.js` holds its PlayFlex menu, lobby and matchmaking.

- Upload every file into the same place; there are no folders.
- **Publish `firestore.rules` again**: friend game invites need the new rules.
- Battles use the free public PeerJS service. Some mobile networks block peer-to-peer connections; fixing that needs a TURN server (`window.STEEL_ICE_SERVERS` in `sd-game.html`).
- The host's phone referees the battle. Keep it on the game; if the host leaves, the battle ends.
- Wins and losses are reported by each player's browser, so they are casual stats.
- iPhone browsers don't allow full screen or rotation lock; players turn the phone by hand.

## Adding a game

Add an entry to `GAME_CATALOG` in `app.js` (shape is documented above it). The game provides `launch`, and `joinRoom` / `createRoom` if it has real multiplayer. When a match finishes, call `window.PlayFlex.recordMatchResult(gameId, 'win' | 'loss' | 'draw')`. Games with rooms will need their own Firestore rules.

## Before public launch

- Have the Terms and Privacy text (`LEGAL` in `app.js`) reviewed and add a contact email.
- **Age and consent:** the app blocks under-13s by self-declared birthday. Some countries set a higher bar. India's Digital Personal Data Protection Act treats under-18s as children and requires verifiable parental consent; this app does not collect it. Get legal advice.
- Reports land in the `reports` collection. Someone has to read them in the console.
- Turn on App Check, and watch Firestore usage. Rules cannot rate-limit, so a determined user could spam reports or messages to friends and use up the daily free quota.
- The profanity filter is a short list, and it can reject innocent names containing those letters.
- Stats are client-written. Don't use them for rankings or rewards.
- Chats are not end-to-end encrypted.
