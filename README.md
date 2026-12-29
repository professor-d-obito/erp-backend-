# SDM Members & Access — Android APK

Standalone mobile admin app connected directly to your Supabase project (`fmpvzmmrbmiumevvcqcr`).

## Build Your `.apk` in GitHub Actions

1. Open **https://github.com/professor-d-obito/erp-backend-/actions**
2. Click **Build SDM Members Android APK** (runs automatically on every push to `main`, or trigger manually via **Run workflow**).
3. When it finishes (green checkmark), download **`sdm-members-access-apk`** from **Artifacts**, unzip `app-debug.apk`, and install it on Android.

## First-Time Login
- Sign up inside the app with your real email (or `admin@sdmachine.site` if you control that inbox).
- Note: only the public Supabase publishable key (`sb_publishable_...`) is included in the client; all data access is enforced by Supabase Row-Level Security (RLS).
