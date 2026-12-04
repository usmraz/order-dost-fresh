const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("1. app.json and eas.json lock Play Store identity, minimal permissions, and Android AAB profile", () => {
  const appJson = JSON.parse(readFile("app.json"));
  const easJson = JSON.parse(readFile("eas.json"));

  assert.equal(appJson.expo.name, "Order Dost");
  assert.equal(appJson.expo.slug, "order-dost");
  assert.equal(appJson.expo.version, "1.0.0");
  assert.equal(appJson.expo.orientation, "portrait");
  assert.equal(appJson.expo.splash.backgroundColor, "#FFF9EF");
  assert.equal(appJson.expo.android.package, "com.nayasawera.orderdost");
  assert.equal(appJson.expo.android.versionCode, 1);
  assert.equal(appJson.expo.icon, "./assets/images/icon.png");
  assert.equal(appJson.expo.android.adaptiveIcon.foregroundImage, "./assets/images/adaptive-foreground.png");

  const perms = appJson.expo.android.permissions || [];
  assert.ok(perms.includes("android.permission.INTERNET"), "Must include INTERNET permission");
  assert.equal(perms.includes("android.permission.CAMERA"), false, "Must not request CAMERA");
  assert.equal(perms.includes("android.permission.RECORD_AUDIO"), false, "Must not request RECORD_AUDIO");
  assert.ok(
    Array.isArray(appJson.expo.android.blockedPermissions) &&
      appJson.expo.android.blockedPermissions.includes("android.permission.CAMERA") &&
      appJson.expo.android.blockedPermissions.includes("android.permission.READ_CONTACTS"),
    "Must block unused sensitive permissions"
  );

  assert.equal(easJson.build.production.android.buildType, "app-bundle");
});

test("2. /playstore/ listing.txt, privacy-policy.md, CHECKLIST.md, build-report.md, and all required image assets exist", () => {
  const listing = readFile("playstore/listing.txt");
  const privacy = readFile("playstore/privacy-policy.md");
  const checklist = readFile("playstore/CHECKLIST.md");
  const buildReport = readFile("playstore/build-report.md");

  assert.ok(listing.includes("Pesticide orders, stock & reports — easy for dealers."));
  assert.ok(listing.includes("Order Dost — Pesticide Orders, Made Easy"));
  assert.ok(listing.includes("Muhammad Usman Razzaq — +92 304 22 888 22 — Naya Sawera Pesticides."));
  assert.ok(listing.includes("Order Dost — Apna Order, Apna Hisaab, Apne Haath Mein."));

  assert.ok(privacy.includes("Device ID") && privacy.includes("No ads") && privacy.includes("Muhammad Usman Razzaq"));
  assert.ok(privacy.includes("+92 304 22 888 22") && privacy.includes("Naya Sawera Pesticides"));

  assert.ok(checklist.includes("$25") && checklist.includes("com.nayasawera.orderdost") && checklist.includes("Pakistan"));
  assert.ok(buildReport.includes("26a99a3c-2963-447f-9777-eaa401720d63"));

  for (const rel of [
    "assets/images/icon.png",
    "assets/images/adaptive-foreground.png",
    "playstore/icon.png",
    "playstore/feature-graphic.png",
    "playstore/screenshot-1-home.png",
    "playstore/screenshot-2-new-order.png",
    "playstore/screenshot-3-stock.png",
    "playstore/screenshot-4-reports.png",
    "playstore/app-release.aab",
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required asset: ${rel}`);
  }
});
