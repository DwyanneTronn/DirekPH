# Direk phone app (Expo Go)

The phone app lives in `mobile/` and talks to **Supabase** (sign-in, database, storage, live job progress).
A separate **worker** (`worker/`) does the video editing. See:

- **[SETUP.md](SETUP.md)**: one-time Supabase + Google sign-in setup, then how to run it
- **[STATUS.md](STATUS.md)**: what works, what is untested, known issues
- **[PLAN.md](PLAN.md)**: how it is put together
- `worker/README.md`: running the worker and the smoke test

Quick start once SETUP.md is done:

```bash
./worker/run.sh                     # terminal 1
cd mobile && npx expo start -c      # terminal 2, then scan the QR with Expo Go (SDK 58)
```

The earlier version of the app, which talked directly to the FastAPI server (Style / Uso / Sponsor / Plan / Edit tabs),
is kept on the `mobile-mvp` branch. The web demo (`./scripts/run.sh`, port 8000) is unchanged.
