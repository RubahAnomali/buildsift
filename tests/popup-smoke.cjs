// Real popup UI and modules, with a controlled browser API for edge cases.
// The separate browser-smoke.cjs exercises the native Chromium permissions.
const assert = require("node:assert/strict");
const { chromium, firefox } = require("playwright");
const path = require("node:path");

async function test(engine) {
  const browser = await engine.launch(
    engine === chromium
      ? { channel: "chromium" }
      : { executablePath: process.env.FIREFOX_BINARY || undefined },
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 396, height: 550 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(4000);
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin !== "https://extension.test" ||
        !/^\/(popup\.(css|html|mjs)|blocking\.mjs|measure\.mjs|player\.mjs)$/.test(
          url.pathname,
        )
      )
        return route.abort();
      return route.fulfill({
        path: path.resolve(
          process.env.EXTENSION_DIR || path.join(__dirname, "../extension"),
          url.pathname.slice(1),
        ),
        contentType: url.pathname.endsWith(".mjs")
          ? "text/javascript"
          : url.pathname.endsWith(".css")
            ? "text/css"
            : "text/html",
      });
    });
    await page.addInitScript(() => {
      const mode = location.search.slice(1);
      const host = "long-".repeat(30) + "example.test";
      const items = [
        {
          type: "script",
          name: "bundle".repeat(50) + ".js",
          source: host,
          bytes: 4200,
        },
        { type: "img", name: "cover.avif", source: host, bytes: 2500 },
      ];
      window.calls = { reads: 0, writes: 0, siteRules: 0 };
      const store =
        mode === "legacy" ? { saved: { key: "old", bytes: 2000 } } : {};
      window.browser = {
        tabs: {
          query: async () => [
            { id: 2, incognito: mode === "private", audible: false },
          ],
        },
        declarativeNetRequest: {
          getDynamicRules: async () => [],
          updateDynamicRules: async () => {
            calls.siteRules++;
          },
          getMatchedRules: async () => {
            throw new Error("unavailable");
          },
        },
        scripting: {
          executeScript: async () => {
            if (mode === "restricted") throw new Error("restricted");
            return [
              {
                result: {
                  host,
                  page: "https://example.test/story",
                  started: Date.now(),
                  items: mode === "empty" ? [] : items,
                  loading: mode === "loading",
                },
              },
            ];
          },
        },
        storage: {
          local: {
            get: async () => {
              calls.reads++;
              return store;
            },
            set: async (data) => {
              calls.writes++;
              Object.assign(store, data);
            },
            remove: async (key) => {
              calls.writes++;
              delete store[key];
            },
          },
        },
      };
      window.stored = store;
    });
    const $ = (s) => page.locator(s);
    const load = async (mode) => {
      await page.goto("https://extension.test/popup.html?" + mode);
      await $("main").waitFor();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
    };
    async function accessibility(name) {
      await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
      const bad = await page.evaluate(async () =>
        (
          await axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
            },
          })
        ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      );
      assert.deepEqual(bad, [], name + " " + JSON.stringify(bad));
    }
    await load("normal");
    assert.match(await $("#matches").innerText(), /unavailable/);
    await accessibility("main popup");
    await $("#largest").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "back");
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await accessibility("download view");
    await page.keyboard.press("Space");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "largest",
    );
    await $("#save").click();
    await $("#clear").waitFor();
    assert.deepEqual(
      await page.evaluate(() => Object.keys(stored.saved).sort()),
      ["bytes", "groups", "key"],
    );
    assert.equal(
      await page.evaluate(() =>
        JSON.stringify(stored).includes("example.test"),
      ),
      false,
    );
    await $("#clear").click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "save");
    await load("private");
    assert.ok(await $("#blocking").isDisabled());
    assert.ok(await $("#comparison").isHidden());
    assert.ok(await $("#clear").isHidden());
    await page.evaluate(() =>
      Promise.all(
        ["blocking", "save", "clear"].map((id) =>
          document.getElementById(id).onclick(),
        ),
      ),
    );
    assert.deepEqual(await page.evaluate(() => calls), {
      reads: 0,
      writes: 0,
      siteRules: 0,
    });
    await accessibility("private popup");
    for (const mode of ["loading", "empty"]) {
      await load(mode);
      assert.ok(await $("#save").isDisabled());
    }
    assert.ok(await $("#largest").isHidden());
    await load("legacy");
    assert.equal(await $("#save").innerText(), "Replace size");
    await page.goto("https://extension.test/popup.html?restricted");
    await $("#status")
      .getByText(/regular website/)
      .waitFor();
    assert.ok(await $("#global").isEnabled());
    assert.ok(await $("main").isHidden());
    assert.deepEqual(errors, []);
    console.log(engine.name(), "popup checks passed");
  } finally {
    await browser.close();
  }
}
(async () => {
  await test(chromium);
  await test(firefox);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
