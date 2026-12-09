# Connecting TikTok / Instagram (not enabled yet)

Direk only learns from **the creator's own** videos, through the platforms' official APIs. It never downloads other people's videos from links.
The app has the screen and a flag (`EXPO_PUBLIC_SOCIAL_CONNECT_ENABLED`, default off). While off, it shows "Coming soon. Upload 3 of your videos instead."

## TikTok
1. Create an app at developers.tiktok.com. Add **Login Kit** and **Display API**.
2. Scopes: `user.info.basic`, `video.list`. Add the redirect URI of the app and (for Expo Go testing) the `exp://` one.
3. Submit the app for TikTok review with a screen recording of the flow. Until approved, only listed test users can connect.
4. Flow: Login Kit OAuth -> worker stores the token (service key only, never the phone) -> Display API `video/list` -> download the user's own video URLs -> run the existing `brand_from_videos` analysis.

## Instagram
1. Meta for Developers: create an app, add **Instagram API with Instagram Login**. Works for **professional (Business/Creator) accounts** only.
2. Scopes: `instagram_business_basic`. Complete App Review and Business Verification for production use.
3. Flow: OAuth -> long-lived token held by the worker -> `/me/media` (VIDEO/REELS) -> analyse the user's own media.

## Wiring it in
- Add `social_connections` (user_id, provider, encrypted token, expires_at) with RLS and no client read access to the token.
- Add a job kind `brand_from_social` that fetches up to 5 recent own videos and reuses `analyze.profile_from_videos`.
- Flip the flag only after the platform review is approved.
