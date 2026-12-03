const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("Group 1 Task 1: Home header has no bottom border divider, smaller padding, and single-row Welcome + Date Pill", () => {
  const src = readFile("app/(tabs)/welcome.tsx");
  const headerStart = src.indexOf("{/* 1. Header */}");
  const scrollStart = src.indexOf("<ScrollView", headerStart);
  assert.ok(headerStart !== -1 && scrollStart !== -1, "Header and ScrollView markers should exist");
  const headerBlock = src.slice(headerStart, scrollStart);

  // No bottom border / divider under header
  assert.equal(
    /borderBottomWidth\s*:\s*1/.test(headerBlock),
    false,
    "Header must not have borderBottomWidth: 1"
  );
  assert.equal(
    /borderBottomColor/.test(headerBlock),
    false,
    "Header must not have borderBottomColor"
  );

  // Reduced header bottom padding (<= 8)
  const padBottomMatch = headerBlock.match(/paddingBottom\s*:\s*(\d+)/);
  assert.ok(padBottomMatch, "Header should define paddingBottom");
  assert.ok(
    Number(padBottomMatch[1]) <= 8,
    `Expected compact header paddingBottom <= 8, got ${padBottomMatch[1]}`
  );

  // Welcome text and Date Pill share a single flexDirection: "row" container with no wrapping
  const welcomeIdx = headerBlock.indexOf("Welcome");
  const dateIdx = headerBlock.indexOf("{formatTodayDate()}");
  assert.ok(welcomeIdx !== -1 && dateIdx !== -1, "Welcome and formatTodayDate() must exist in header");

  const betweenTitleAndWelcome = headerBlock.slice(
    headerBlock.indexOf("Order Dost"),
    dateIdx + "{formatTodayDate()}".length
  );
  assert.ok(
    /flexDirection\s*:\s*["']row["']/.test(betweenTitleAndWelcome),
    "Welcome and Date Pill must share a flexDirection: 'row' container"
  );
  assert.equal(
    /flexWrap\s*:\s*["']wrap["']/.test(betweenTitleAndWelcome),
    false,
    "Welcome + Date Pill row must not wrap"
  );
  assert.ok(
    /numberOfLines=\{1\}/.test(headerBlock.slice(welcomeIdx - 120, dateIdx + 40)),
    "Welcome and Date Pill must enforce single line (numberOfLines={1})"
  );
});

test("Group 1 Task 2: Light theme removes all Blue/Cyan/Light-Blue tokens and keeps 4-color Warm Harvest palette + Tactile Pop", () => {
  const welcomeSrc = readFile("app/(tabs)/welcome.tsx");
  const colorsSrc = readFile("constants/colors.ts");
  const dsSrc = readFile("components/DesignSystem.tsx");

  const bannedLightHexes = [
    "#3B82F6",
    "#3B49DF",
    "#42A5F5",
    "#00B8FF",
    "#29C5FF",
    "#E3E8F7",
    "#E4E9F8",
    "#4F6294",
    "#3B5BFF",
    "#2554F5",
    "#5D44F8",
    "#F8FAFF",
  ];

  // Check LIGHT_TOKENS block in welcome.tsx
  const lightTokensMatch = welcomeSrc.match(/const LIGHT_TOKENS:\s*ThemeTokens\s*=\s*\{[\s\S]*?\};/);
  assert.ok(lightTokensMatch, "LIGHT_TOKENS should exist in welcome.tsx");
  const lightTokensBlock = lightTokensMatch[0];

  for (const hex of bannedLightHexes) {
    assert.equal(
      lightTokensBlock.toUpperCase().includes(hex),
      false,
      `LIGHT_TOKENS must not contain ${hex}`
    );
  }
  assert.ok(lightTokensBlock.includes('background: "#FFF9EF"'));
  assert.ok(lightTokensBlock.includes('surface: "#FFFFFF"'));
  assert.ok(lightTokensBlock.includes('sectionHeading: "#C2410C"'));
  assert.ok(lightTokensBlock.includes('primaryText: "#141B2D"'));
  assert.ok(lightTokensBlock.includes('mutedText: "#5A6582"'));
  assert.ok(lightTokensBlock.includes('secondaryPillBg: "#FFF1E5"'));
  assert.ok(lightTokensBlock.includes('secondaryText: "#C2410C"'));

  // Check inline Light branches in welcome.tsx (after DARK_TOKENS)
  const afterTokens = welcomeSrc.slice(welcomeSrc.indexOf("export default function WelcomeScreen"));
  assert.equal(
    afterTokens.includes('"#42A5F5"'),
    false,
    "welcome.tsx must not use #42A5F5 for Light badge"
  );
  assert.equal(
    afterTokens.includes('"#00B8FF"'),
    false,
    "welcome.tsx must not use #00B8FF in Light mode"
  );
  assert.equal(
    afterTokens.includes('"#E3E8F7"'),
    false,
    "welcome.tsx must not use #E3E8F7 in Light mode"
  );
  assert.equal(
    afterTokens.includes('"#E4E9F8"'),
    false,
    "welcome.tsx must not use #E4E9F8 in Light mode"
  );
  assert.equal(
    afterTokens.includes('"#F8FAFF"'),
    false,
    "welcome.tsx must not use #F8FAFF in Light mode"
  );
  assert.equal(
    afterTokens.includes('"#4F6294"'),
    false,
    "welcome.tsx must not use #4F6294 in Light mode"
  );
  assert.ok(
    afterTokens.includes('badgeBg: isDark ? "#F0625D" : "#EF5350"'),
    "Check Delivery badge must keep #EF5350 in Light"
  );
  assert.ok(
    afterTokens.includes('badgeBg: isDark ? "#29B6F6" : "#FF7A00"'),
    "ABS Policies badge must use #FF7A00 in Light"
  );

  // Check colors.light block in constants/colors.ts
  const colorsLightMatch = colorsSrc.match(/light:\s*\{[\s\S]*?\},\s*\r?\n\s*dark:/);
  assert.ok(colorsLightMatch, "colors.light block should exist in constants/colors.ts");
  const colorsLightBlock = colorsLightMatch[0];
  for (const hex of bannedLightHexes) {
    assert.equal(
      colorsLightBlock.toUpperCase().includes(hex),
      false,
      `colors.light must not contain ${hex}`
    );
  }

  // Check DesignSystem.tsx back button Light tint
  assert.equal(
    dsSrc.includes('"#E4E9F8"'),
    false,
    "DesignSystem.tsx must not use #E4E9F8 in Light mode"
  );

  // Verify Tactile Pop CTA and Tiles remain intact
  assert.ok(welcomeSrc.includes("height: 56"));
  assert.ok(welcomeSrc.includes("shadowOpacity: 0.3"));
  assert.ok(welcomeSrc.includes("pressed ? 0.98 : 1"));
  assert.ok(welcomeSrc.includes("width: 58"));
  assert.ok(welcomeSrc.includes("pressed ? 0.96 : 1"));
});

test("Group 1 Task 3: Bottom Navigation uses Light #FFF9EF/#FF7A00/#5A6582 and Dark #101522/#FFB800/#94A3B8 with no Blue/FACC15", () => {
  const tabSrc = readFile("app/(tabs)/_layout.tsx");
  const colorsSrc = readFile("constants/colors.ts");

  // Removed old colors
  for (const oldHex of ["#FACC15", "#0F172A", "#1E293B", "#64748B", "#D97706"]) {
    assert.equal(
      tabSrc.toUpperCase().includes(oldHex),
      false,
      `app/(tabs)/_layout.tsx must not contain ${oldHex}`
    );
  }

  // Light and Dark exact colors in tab layout
  assert.ok(tabSrc.includes('"#FFF9EF"'), "Light tab bar background must be #FFF9EF");
  assert.ok(tabSrc.includes('"#FF7A00"'), "Light active tab icon/label must be #FF7A00");
  assert.ok(tabSrc.includes('"#5A6582"'), "Light inactive tab must be #5A6582");
  assert.ok(tabSrc.includes('"#101522"'), "Dark tab bar background must be #101522");
  assert.ok(tabSrc.includes('"#FFB800"'), "Dark active tab icon/label must be #FFB800");
  assert.ok(tabSrc.includes('"#94A3B8"'), "Dark inactive tab must be #94A3B8");

  // Active icon uses tint color directly (not #0B1120) and active label is bold
  assert.equal(tabSrc.includes('"#0B1120"'), false, "Active tab icon must use #FF7A00/#FFB800, not #0B1120");
  assert.ok(tabSrc.includes("Inter_700Bold"), "Active tab label must be bold (Inter_700Bold)");

  // constants/colors.ts synced
  assert.ok(colorsSrc.includes('tabBarBg: "#101522"'));
  assert.ok(colorsSrc.includes('tabActive: "#FFB800"'));
  assert.ok(colorsSrc.includes('tabBarBg: "#FFF9EF"'));
  assert.ok(colorsSrc.includes('tabActive: "#FF7A00"'));
  assert.ok(colorsSrc.includes('tabInactive: "#5A6582"'));
});

test("Group 1 Task 4 & 5: Translucent transparent StatusBar lets Dark gradient (#101522 -> #161D2E) and Light (#FFF9EF) extend to very top with SafeArea insets padding", () => {
  const rootLayoutSrc = readFile("app/_layout.tsx");
  const welcomeSrc = readFile("app/(tabs)/welcome.tsx");
  const dsSrc = readFile("components/DesignSystem.tsx");

  // StatusBar translucent + transparent in ThemedAppShell
  const shellStart = rootLayoutSrc.indexOf("function ThemedAppShell");
  const shellEnd = rootLayoutSrc.indexOf("export default function RootLayout");
  assert.ok(shellStart !== -1 && shellEnd !== -1);
  const shellBlock = rootLayoutSrc.slice(shellStart, shellEnd);

  assert.ok(
    /translucent=\{true\}/.test(shellBlock),
    "ThemedAppShell StatusBar must set translucent={true}"
  );
  assert.ok(
    /backgroundColor="transparent"|backgroundColor=\{"transparent"\}/.test(shellBlock),
    "ThemedAppShell StatusBar must set backgroundColor='transparent'"
  );
  assert.ok(
    /style=\{isDark \? "light" : "dark"\}/.test(shellBlock),
    "ThemedAppShell StatusBar must set style={isDark ? 'light' : 'dark'}"
  );

  // SafeAreaView & GestureHandlerRootView transparent without top edge in ThemedAppShell
  assert.ok(
    /edges=\{\["left", "right"\]\}/.test(shellBlock),
    "ThemedAppShell SafeAreaView must omit 'top' edge so gradient extends under status bar"
  );
  assert.ok(
    shellBlock.includes('backgroundColor: "transparent"'),
    "ThemedAppShell SafeAreaView and GestureHandlerRootView must use transparent background"
  );

  // WelcomeScreen header pads by insets.top
  const headerStart = welcomeSrc.indexOf("{/* 1. Header */}");
  const scrollStart = welcomeSrc.indexOf("<ScrollView", headerStart);
  const headerBlock = welcomeSrc.slice(headerStart, scrollStart);
  assert.ok(
    headerBlock.includes("insets.top"),
    "WelcomeScreen header must pad top with insets.top"
  );

  // ScreenBackground also pads by insets.top so other screens clear the status bar
  assert.ok(
    dsSrc.includes("useSafeAreaInsets") && dsSrc.includes("insets.top"),
    "ScreenBackground in DesignSystem.tsx must apply insets.top padding"
  );

  assert.equal(
    rootLayoutSrc.includes('"#0f172a"'),
    false,
    "app/_layout.tsx must not use #0f172a grey status bar background"
  );
});
