# Google Play Console Release Checklist — Order Dost

## Part A: Ready in `/playstore/` & Repository

- [x] **App Identity Locked (`app.json`):**
  - Name: `Order Dost`
  - Slug: `order-dost`
  - Package: `com.nayasawera.orderdost` (PERMANENT)
  - Version: `1.0.0` | Android `versionCode`: `1`
  - Orientation: `portrait` | Splash BG: `#FFF9EF`
  - Minimal Permissions: `INTERNET` (licensing), `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` (backup), unused dangerous permissions blocked
- [x] **EAS Build Config (`eas.json`):** Production profile configured for Android App Bundle (`app-bundle`)
- [x] **Android App Bundle:** `/playstore/app-release.aab` (+ `/playstore/build-report.txt`)
- [x] **Store Graphics:**
  - `/playstore/icon.png` (512x512 PNG resized from 1024x1024 branded icon)
  - `/playstore/feature-graphic.png` (1024x500 PNG — *"Order Dost — Pesticide Orders Made Easy"*)
  - `/playstore/screenshot-1-home.png` (1080x1920)
  - `/playstore/screenshot-2-new-order.png` (1080x1920)
  - `/playstore/screenshot-3-stock.png` (1080x1920)
  - `/playstore/screenshot-4-reports.png` (1080x1920)
- [x] **Store Listing Copy:** `/playstore/listing.txt` (exact Short + Full Description)
- [x] **Privacy Policy Text:** `/playstore/privacy-policy.md` (ready to paste onto public webpage)

---

## Part B: Manual Steps Required in Google Play Console (Do NOT Skip)

1. **Create Google Play Console Developer Account ($25 one-time fee):**
   - Sign in at https://play.google.com/console and complete identity/organization verification.
2. **Create App:**
   - App name: `Order Dost`
   - Default language: `English`
   - App or game: `App` | Free or paid: `Free` (licensing handled externally via Device ID)
   - Verify package identifier matches **`com.nayasawera.orderdost`**.
3. **Host & Paste Privacy Policy URL:**
   - Host the contents of `/playstore/privacy-policy.md` on a public HTTPS webpage (e.g., website or GitHub Pages).
   - Paste that public URL under **App content -> Privacy policy**.
4. **Complete Data Safety Form:**
   - Does app collect/share user data? **Yes** (Device or other IDs only).
   - Select **Device or other IDs**:
     - Collected: **Yes** | Shared: **No** | Ephemeral: **No**
     - Required or optional: **Required** (App functionality / Fraud prevention, security, and compliance / Licensing)
     - Encrypted in transit: **Yes (HTTPS)**
   - Confirm no Contacts, Location, Photos, Financial info, or Ads SDKs are collected.
5. **Fill Remaining App Content Declarations:**
   - **Ads:** No, my app does not contain ads.
   - **App access:** Note that all features are usable during the automatic 5-day trial or provide a test Device ID enabled in Google Sheets for Google reviewers if requested.
   - **Content rating (IARC):** Complete questionnaire (Business/Productivity app -> Everyone / PEGI 3).
   - **Target audience:** 18 and over (business/dealer tool — avoids child-directed family policy checks).
   - **Government apps / Health / Financial features:** Select No where not applicable.
6. **Set Store Listing & Graphics:**
   - Paste **Short Description** and **Full Description** verbatim from `/playstore/listing.txt`.
   - Upload `/playstore/icon.png` (512x512).
   - Upload `/playstore/feature-graphic.png` (1024x500).
   - Upload `screenshot-1-home.png` through `screenshot-4-reports.png` under **Phone screenshots**.
   - App category: `Business` (or `Productivity`).
   - Contact details: `Muhammad Usman Razzaq`, `+92 304 22 888 22`.
7. **Select Countries & Release Track:**
   - Under **Production -> Countries/regions**, select **Pakistan** (plus any other desired countries).
   - Create **Production** release -> Upload `/playstore/app-release.aab` -> Add release notes (`Initial v1.0.0 release`) -> Review and **Send for review / Publish**.
