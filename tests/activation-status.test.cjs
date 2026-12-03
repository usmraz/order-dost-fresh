const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("1. utils/license.ts logic is completely untouched", () => {
  const diff = execFileSync("git", ["diff", "--", "utils/license.ts"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(diff.trim(), "", "utils/license.ts must have zero modifications");
});

test("2. Activation & Status screen shows all required license fields, buttons, Settings link, and Group 2 Back", () => {
  const screenSrc = readFile("app/activation-status.tsx");
  const settingsSrc = readFile("app/(tabs)/settings.tsx");
  const layoutSrc = readFile("app/_layout.tsx");

  assert.ok(
    settingsSrc.includes("Activation & Status") &&
      settingsSrc.includes('"/activation-status"'),
    "Settings must link to Activation & Status screen"
  );
  assert.ok(
    layoutSrc.includes('name="activation-status"'),
    "Root Stack must register activation-status"
  );
  assert.ok(screenSrc.includes("showBack"), "Must use ScreenHeader showBack for Group 2 Back");
  for (const label of [
    '"ACTIVE"',
    '"TRIAL"',
    '"EXPIRED"',
    "License Type",
    "Reason",
    "First Launch",
    "Last Verified Online",
    "Offline Grace",
    "Expires",
    "DEVICE ID",
    "Check Again",
    "Copy Device ID",
    "AdminContactCard",
  ]) {
    assert.ok(screenSrc.includes(label), `Activation & Status screen must include ${label}`);
  }
  assert.equal(
    /activation\s*code|password/i.test(screenSrc),
    false,
    "Must not add activation codes or passwords"
  );
});

test("3. Admin Contact Card renders exact details and WhatsApp/Call/Copy buttons with +92 304 22 888 22", () => {
  const cardSrc = readFile("components/AdminContactCard.tsx");

  assert.ok(cardSrc.includes("Need Help? Contact Admin"));
  assert.ok(cardSrc.includes("Muhammad Usman Razzaq"));
  assert.ok(cardSrc.includes("Naya Sawera Pesticides"));
  assert.ok(cardSrc.includes("+92 304 22 888 22"));
  assert.ok(cardSrc.includes("#25D366"), "WhatsApp button must use green #25D366");
  assert.ok(
    cardSrc.includes("Hello, my Device ID is ${safeId}, please activate my Order Dost."),
    "WhatsApp message must auto-fill Device ID"
  );
  assert.ok(
    cardSrc.includes('ADMIN_WHATSAPP_DIGITS = "923042288822"') &&
      cardSrc.includes("https://wa.me/${ADMIN_WHATSAPP_DIGITS}"),
    "Must link WhatsApp to +923042288822"
  );
  assert.ok(cardSrc.includes("tel:${ADMIN_PHONE_DIAL}") && cardSrc.includes("+923042288822"));
  assert.ok(cardSrc.includes("Clipboard.setStringAsync(ADMIN_PHONE_DISPLAY)"));
});

test("4. Trial and Offline LicenseBanner are tappable to Activation screen with hint, chevron, scale 0.98, and Haptics", () => {
  const bannerSrc = readFile("components/LicenseBanner.tsx");

  assert.ok(bannerSrc.includes('router.push("/activation-status")'));
  assert.ok(bannerSrc.includes("Tap to view"));
  assert.ok(bannerSrc.includes('name="chevron-right"'));
  assert.ok(bannerSrc.includes("0.98"));
  assert.ok(bannerSrc.includes("Haptics.selectionAsync"));
  assert.ok(bannerSrc.includes("Check Again"), "Trial banner keeps Check Again control");
});

test("5. LicenseLock keeps lock behavior, adds Last Verified, Offline Grace Left, Backup Data, and Admin Contact Card", () => {
  const lockSrc = readFile("components/LicenseLock.tsx");
  const layoutSrc = readFile("app/_layout.tsx");
  const backupSrc = readFile("utils/lockedBackup.ts");

  assert.ok(lockSrc.includes("Last Verified Online"));
  assert.ok(lockSrc.includes("Offline Grace Left"));
  assert.ok(lockSrc.includes("Backup Data"));
  assert.ok(lockSrc.includes("exportStoredDataBackup"));
  assert.ok(lockSrc.includes("AdminContactCard"));
  assert.ok(lockSrc.includes("Check Again") && lockSrc.includes("Copy ID"));
  assert.ok(
    layoutSrc.includes("verifiedAtMs={licenseStatus.verifiedAtMs}") &&
      layoutSrc.includes("graceDaysLeft={licenseStatus.graceDaysLeft}"),
    "RootLayout must pass verifiedAtMs and graceDaysLeft to LicenseLock"
  );
  assert.ok(backupSrc.includes("order_dost_app_data_v5"), "Locked backup must read stored AppData key");
});
