# Agent Guide

## Repository goals

Live Mixer is a React/TypeScript PWA for managing live audio sets locally. Prioritize:

- No uploads or network dependencies when playing saved sets
- A modular UI usable on desktop, smartphones, and tablets
- An audio engine separate from the React UI
- Resilient persistence for sets and audio Blobs
- Static builds that are easy to serve with Nginx or Docker

## Structure

- `src/App.tsx`: screen, set, and import coordination
- `src/components/`: presentational components for tracks and the master panel
- `src/audioEngine.ts`: Web Audio API, playback, play, pause, stop, seek, and fades
- `src/db.ts`: Dexie IndexedDB schema and set operations
- `src/types.ts`: domain types
- `src/styles.css`: mixer styles
- `vite.config.ts`: Vite build and PWA configuration

## Conventions

- Use strict TypeScript and avoid `any`.
- Keep HTMLAudioElement and AudioContext out of React state.
- Update React state only for UI state, progress, and controls; keep the audio engine imperative.
- Every persisted setting must belong to `LiveSet` or `TrackSettings`.
- Keep temporary sessions separate from saved sets: do not call `saveSet` for a temporary session.
- Store Blobs in `db.audio`; `LiveSet.tracks` contains only `fileId` references.
- Use small components and class-based CSS. Do not introduce Tailwind without a documented migration.
- Do not use remote endpoints for data or audio.
- Use English for all application text, accessibility labels, errors, comments, and documentation, even when requests are written in another language.

## Commands

```bash
npm install
npm run dev
npm run build
npm run lint
npm run preview
docker compose up --build
```

## Change guidelines

- Add tests or TypeScript checks for every new persisted transformation.
- Check narrow desktop layouts and touch devices, including Safari on iPad.
- For audio changes, check playback and stop from the beginning, pause/resume, loops, simultaneous fades, and combined master volume.
- When changing the Dexie schema, add a new version in `src/db.ts` with an explicit migration.
- When changing the PWA manifest or offline behavior, verify the build with `npm run preview`, not just `npm run dev`.

## Minimum acceptance criteria

- A set can be created, saved, and reopened after a reload.
- Imported files remain available offline on the same origin.
- Stop resets playback to the beginning, pause preserves the current position, and simultaneous playback works.
- Fade in and fade out can be interrupted or reversed.
- Docker serves the app over local HTTP; production PWA deployments require HTTPS.
