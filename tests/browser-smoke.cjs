const { chromium } = require("playwright");
const http = require("node:http");
const assert = require("node:assert/strict");
const server = http.createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Timing-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.url.startsWith("/script.js")) {
    res.setHeader("Content-Type", "text/javascript");
    res.end("window." + req.url.split("?")[1] + "=true;" + " ".repeat(12000));
    return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(
    '<title>Local test</title><main>Regular article</main><script src="/script.js?good"></script><script src="http://test.doubleclick.net:' +
      server.address().port +
      '/script.js?ad"></script>',
  );
});
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const context = await chromium.launchPersistentContext("", {
    ignoreDefaultArgs: ["--disable-extensions"],
    headless: true,
    ...(process.env.CHROMIUM_BINARY
      ? { executablePath: process.env.CHROMIUM_BINARY }
      : { channel: "chromium" }),
    args: [
      "--enable-unsafe-extension-debugging",
      "--no-proxy-server",
      "--host-resolver-rules=MAP test.doubleclick.net 127.0.0.1, MAP reading.test 127.0.0.1, MAP other.test 127.0.0.1, MAP www.youtube.com 127.0.0.1, MAP open.spotify.com 127.0.0.1",
    ],
  });
  try {
    const page = context.pages()[0];
    page.setDefaultTimeout(8000);

    const admin = await context.browser().newBrowserCDPSession();
    const { id } = await admin.send("Extensions.loadUnpacked", {
      path:
        process.env.EXTENSION_DIR ||
        require("node:path").resolve(__dirname, "../extension"),
    });
    const { targetId } = (
      await admin.send("Target.getTargets", { filter: [{ type: "tab" }] })
    ).targetInfos[0];
    console.log("extension loaded", id);
    const visit = async (host, blocked) => {
      await page.goto("http://" + host + ":" + server.address().port);
      let flags = await page.evaluate(() => [!!window.good, !!window.ad]);
      console.log(host, flags);
      assert.deepEqual(flags, [true, !blocked]);
    };
    // Wait for installation before serving the first fixture.
    await page.waitForTimeout(800);
    await visit("reading.test", true);
    // Chromium exposes extension popups as separate DevTools targets outside the page list.
    const open = async () => {
      await admin.send("Extensions.triggerAction", { id, targetId });
      let target;
      for (let attempt = 0; attempt < 45 && !target; attempt++) {
        await page.waitForTimeout(100);
        target = (await admin.send("Target.getTargets")).targetInfos.find(
          (t) => t.url === "chrome-extension://" + id + "/popup.html",
        );
      }
      if (!target) throw Error("No popup");
      const { sessionId } = await admin.send("Target.attachToTarget", {
        targetId: target.targetId,
        flatten: false,
      });
      let n = 0;
      function send(method, params = {}) {
        return new Promise((resolve, reject) => {
          const id = ++n;
          function onMessage(e) {
            if (e.sessionId !== sessionId) return;
            const data = JSON.parse(e.message);
            if (data.id !== id) return;
            admin.off("Target.receivedMessageFromTarget", onMessage);
            clearTimeout(timeout);
            if (data.error) reject(Error(data.error.message));
            else resolve(data.result);
          }
          const timeout = setTimeout(() => {
            admin.off("Target.receivedMessageFromTarget", onMessage);
            reject(new Error("Popup did not answer " + method));
          }, 5000);
          admin.on("Target.receivedMessageFromTarget", onMessage);
          admin
            .send("Target.sendMessageToTarget", {
              sessionId,
              message: JSON.stringify({ method, params, id }),
            })
            .catch(reject);
        });
      }
      const run = async (expression) => {
        const result = await send("Runtime.evaluate", {
          expression,
          returnByValue: true,
        });
        if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
        return result.result.value;
      };
      const popup = {
        locator(selector) {
          const el = "document.querySelector('" + selector + "')";
          return {
            innerText: () => run(el + ".innerText"),
            async click() {
              await run(el + ".click()");
              await page.waitForTimeout(170);
            },
            async waitFor(opts) {
              for (let i = 0; i < 25; i++) {
                if ((await run(el + "?.hidden")) === (opts.state === "hidden"))
                  return;
                await page.waitForTimeout(100);
              }
              throw Error("Timed out at " + selector);
            },
          };
        },

        async close() {
          await admin.send("Target.closeTarget", { targetId: target.targetId });
          await page.waitForTimeout(150);
        },
      };

      await popup.locator("main").waitFor({});
      return popup;
    };
    let popup = await open();
    assert.equal(
      await popup.locator("#matches").innerText(),
      "1 request blocked",
    );
    await popup.locator("#largest").click();
    await popup.locator("#downloads").waitFor({});
    assert.match(await popup.locator("#files").innerText(), /script\.js/);
    assert.equal(await popup.locator("#fileHost").innerText(), "reading.test");
    await popup.locator("#back").click();
    await popup.locator("#overview").waitFor({});
    assert.equal(await popup.locator("#blocking").innerText(), "On");
    await popup.locator("#save").click();
    await popup.locator("#clear").waitFor({});
    await popup.locator("#blocking").click();
    await popup.locator("#reload").waitFor({});
    await popup.locator("#matches").waitFor({ state: "hidden" });
    assert.equal(
      await popup.locator("#pauseTitle").innerText(),
      "Paused on this site",
    );
    await popup.locator("#global").click();
    assert.match(await popup.locator("#preference").innerText(), /stay paused/);
    await popup.locator("#global").click();
    assert.equal(await popup.locator("#blocking").innerText(), "Off");
    await popup.close();
    await visit("reading.test", false);
    popup = await open();
    assert.equal(await popup.locator("#blocking").innerText(), "Off");
    assert.match(await popup.locator("#change").innerText(), /more vs/);
    assert.match(
      await popup.locator("#driver").innerText(),
      /Scripts changed most/,
    );
    await popup.locator("#clear").click();
    await popup.locator("#driver").waitFor({ state: "hidden" });
    await popup.locator("#clear").waitFor({ state: "hidden" });
    await popup.close();
    await visit("other.test", true);
    popup = await open();
    await popup.locator("#global").click();
    assert.equal(await popup.locator("#blocking").innerText(), "Off");
    await popup.close();
    await visit("other.test", false);
    popup = await open();
    assert.equal(await popup.locator("#global").innerText(), "Off");
    assert.match(
      await popup.locator("#preference").innerText(),
      /resume with ad blocking/,
    );
    await popup.locator("#global").click();
    await popup.close();
    await visit("other.test", true);
    await visit("reading.test", false);
    popup = await open();
    await popup.locator("#blocking").click();
    await popup.locator("#reload").waitFor({});
    await popup.close();
    await visit("reading.test", true);
    await visit("open.spotify.com", true);
    popup = await open();
    await popup.locator("#mute").click();
    assert.equal(await popup.locator("#mute").innerText(), "Unmute tab");
    await popup.locator("#mute").click();
    assert.equal(await popup.locator("#mute").innerText(), "Mute tab");
    await popup.close();
    // Exercise a local player fixture without contacting a streaming account.
    await page.route("https://www.youtube.com/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<div id="movie_player" class="ad-showing"><button class="ytp-skip-ad-button" disabled onclick="this.textContent=123">Skip</button></div>',
      }),
    );
    await page.goto("https://www.youtube.com/local-fixture");
    popup = await open();
    await popup.locator("#skip").click();
    assert.match(await popup.locator("#feedback").innerText(), /No available/);
    await page.locator("button").evaluate((el) => (el.disabled = false));
    const player = page.locator("#movie_player");
    await player.evaluate((el) => (el.style.opacity = "0"));
    await popup.locator("#skip").click();
    assert.match(await popup.locator("#feedback").innerText(), /No available/);
    assert.equal(await page.locator("button").textContent(), "Skip");
    await player.evaluate((el) => (el.style.opacity = "1"));
    await popup.locator("#skip").click();
    assert.equal(await page.locator("button").innerText(), "123");
    await popup.close();
    console.log("PASS");
  } finally {
    await context.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  server.close();
  process.exitCode = 1;
});
