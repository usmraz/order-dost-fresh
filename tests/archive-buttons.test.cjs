const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("Archive order cards use 3-row Tactile Pop layout: Check Delivery, Revise Order + Duplicate this Order, View Delivery link", () => {
  const archiveSrc = readFile("app/(tabs)/archive.tsx");
  const deliverySrc = readFile("app/delivery-check.tsx");

  // Renamed buttons
  assert.equal(
    archiveSrc.includes("Revise & Resend"),
    false,
    "Must rename 'Revise & Resend' to 'Revise Order'"
  );
  assert.equal(
    archiveSrc.includes("Regenerate Order"),
    false,
    "Must rename 'Regenerate Order' to 'Duplicate this Order'"
  );
  assert.ok(archiveSrc.includes("Revise Order"), "Must include 'Revise Order'");
  assert.ok(archiveSrc.includes("Duplicate this Order"), "Must include 'Duplicate this Order'");
  assert.ok(archiveSrc.includes("Check Delivery"), "Must include 'Check Delivery'");
  assert.ok(archiveSrc.includes("View Delivery"), "Must include 'View Delivery'");

  // Row 1: Check Delivery primary height 52
  assert.ok(
    archiveSrc.includes("getPrimaryCtaStyle(pressed, 52)"),
    "Check Delivery must use getPrimaryCtaStyle(pressed, 52) (gradient, glow, scale 0.98)"
  );

  // Row 2: 50/50 secondary tiles (#252D3F Dark / #FFFFFF Light, 1px glass border)
  assert.ok(archiveSrc.includes('"#252D3F"'), "Secondary tiles must use #252D3F in Dark");
  assert.ok(archiveSrc.includes('"#FFFFFF"'), "Secondary tiles must use #FFFFFF in Light");

  // Row 3: View Delivery small centered #FF7A00 14px Medium text link passing viewOnly
  assert.ok(archiveSrc.includes('"#FF7A00"'), "View Delivery text link must use #FF7A00");
  assert.ok(
    archiveSrc.includes("fontSize: 14") && archiveSrc.includes("Inter_500Medium"),
    "View Delivery must be 14px Medium text link"
  );
  assert.ok(
    archiveSrc.includes('viewOnly: "1"'),
    "View Delivery must open delivery-check in viewOnly mode"
  );

  // No green regenerate button
  assert.equal(
    archiveSrc.includes("colors.successText"),
    false,
    "Archive must not use green successText buttons"
  );

  // delivery-check.tsx enforces viewOnly read-only mode
  assert.ok(
    deliverySrc.includes("viewOnly") && deliverySrc.includes("isReadOnly"),
    "delivery-check.tsx must enforce read-only mode when viewOnly='1'"
  );
});
