import { skipAvailableAd } from "../extension/player.mjs";
import { globallyEnabled, toggleGlobal } from "../extension/blocking.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  exactHost,
  exceptionFor,
  toggleRules,
} from "../extension/blocking.mjs";
import {
  largestChange,
  difference,
  pageKey,
  size,
  summarize,
} from "../extension/measure.mjs";

const json = (name) =>
  JSON.parse(readFileSync(new URL("../extension/" + name, import.meta.url)));

test("blocking stays third-party only and never targets top-level navigation", () => {
  const manifest = json("manifest.json");
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.host_permissions, undefined);
  assert.deepEqual(manifest.permissions.toSorted(), [
    "activeTab",
    "declarativeNetRequest",
    "scripting",
    "storage",
  ]);
  const [resource] = manifest.declarative_net_request.rule_resources;
  assert.equal(resource.enabled, true);
  assert.equal(resource.id, "ads");
  const rules = json(resource.path);
  assert.ok(rules.length > 0);
  for (const rule of rules) {
    assert.equal(rule.action.type, "block");
    assert.equal(rule.condition.domainType, "thirdParty");
    assert.ok(rule.condition.excludedResourceTypes.includes("main_frame"));
    assert.ok(rule.priority < 10);
    const domains = rule.condition.requestDomains;
    assert.ok(domains.length > 0);
    assert.equal(new Set(domains).size, domains.length);
    for (const domain of domains)
      assert.match(domain, /^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
  }
});

test("a pause only matches the exact host including optional port", () => {
  const match = new RegExp(exactHost("news.example"));
  assert.ok(match.test("https://news.example/article"));
  assert.ok(match.test("http://news.example:8080/"));
  for (const name of [
    "news.example.test",
    "sub.news.example",
    "newsXexample",
    "other.example/news.example",
  ]) {
    assert.equal(match.test("https://" + name + "/"), false);
  }
  assert.ok(new RegExp(exactHost("[::1]")).test("http://[::1]:8080/"));
});

test("two sites can be paused and resumed independently", () => {
  const a = toggleRules([], "a.test").addRules[0];
  const b = toggleRules([a], "b.test").addRules[0];
  assert.notEqual(a.id, b.id);
  assert.equal(a.action.type, "allowAllRequests");
  assert.deepEqual(a.condition.resourceTypes, ["main_frame"]);
  assert.equal(exceptionFor([a], "b.test"), undefined);
  assert.deepEqual(toggleRules([a, b], "b.test"), { removeRuleIds: [b.id] });
  assert.equal(exceptionFor([a, b], "a.test"), a);
});

test("unreported and cached transfers never inflate measured totals", () => {
  const result = summarize([
    { name: "code", type: "script", bytes: 1000 },
    { name: "page", type: "document", bytes: 300 },
    { name: "photo.AVIF", type: "css", bytes: 3000 },
    { name: "font.woff2", type: "css", bytes: 0, cached: true },
    { name: "private", type: "img", bytes: 0 },
  ]);
  assert.equal(result.bytes, 4300);
  assert.equal(result.groups.Images, 3000);
  assert.equal(result.groups.Scripts, 1000);
  assert.equal(result.files[0].name, "photo.AVIF");
  assert.equal(result.hidden, 1);
  assert.equal(result.cached, 1);
});

test("page comparisons keep a stable digest and report changes in both directions", async () => {
  const key = await pageKey("https://site.test/article");
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(key, await pageKey("https://site.test/article"));
  assert.notEqual(key, await pageKey("https://site.test/other"));
  assert.equal(difference(500, 3000), "2.5 KB less");
  assert.equal(difference(5000, 3000), "2 KB more");
  assert.equal(difference(0, 0), "Same measured size");
  assert.equal(size(1000000), "1 MB");
});

test("a global pause has its own ID and leaves site preferences alone", () => {
  const site = toggleRules([], "news.test").addRules[0];
  assert.ok(globallyEnabled([site]));
  const global = toggleGlobal([site]).addRules[0];
  assert.equal(global.action.type, "allow");
  assert.ok(global.priority > site.priority);
  assert.notEqual(global.id, site.id);
  assert.equal(globallyEnabled([site, global]), false);
  assert.deepEqual(toggleGlobal([site, global]), {
    removeRuleIds: [global.id],
  });
});

test("the player action only invokes a visible, enabled skip control during an ad", () => {
  let clicks = 0;
  const button = {
    disabled: true,
    getAttribute: () => null,
    getClientRects: () => [{ width: 72, height: 32 }],
    parentElement: { opacity: "1" },
    click() {
      clicks++;
    },
  };
  const player = { querySelectorAll: () => [button] };
  globalThis.location = { hostname: "www.youtube.com" };
  globalThis.document = {
    querySelector: (selector) =>
      selector === "#movie_player.ad-showing" ? player : null,
  };
  globalThis.getComputedStyle = (node) => ({
    visibility: "visible",
    opacity: node.opacity ?? "1",
  });
  try {
    assert.equal(skipAvailableAd(), false);
    button.disabled = false;
    button.parentElement.opacity = "0";
    assert.equal(skipAvailableAd(), false);
    button.parentElement.opacity = "1";
    button.parentElement.inert = true;
    assert.equal(skipAvailableAd(), false);
    button.parentElement.inert = false;
    assert.equal(skipAvailableAd(), true);
    button.getClientRects = () => [{ width: 0, height: 32 }];
    assert.equal(skipAvailableAd(), false);
    button.getClientRects = () => [];
    assert.equal(skipAvailableAd(), false);
    globalThis.location.hostname = "fake.test";
    assert.equal(skipAvailableAd(), false);
    assert.equal(clicks, 1);
  } finally {
    delete globalThis.document;
    delete globalThis.location;
    delete globalThis.getComputedStyle;
  }
});

test("comparisons show the largest absolute change even if net transfer is flat", () => {
  assert.deepEqual(
    largestChange(
      { Images: 0, Scripts: 500, Media: 100 },
      { Images: 600, Scripts: 0, Media: 0 },
    ),
    { title: "Images", delta: -600 },
  );
  assert.deepEqual(
    largestChange({ Images: 300, Scripts: 900 }, { Images: 200, Scripts: 0 }),
    { title: "Scripts", delta: 900 },
  );
});

test("legacy, incomplete and equal baselines never suggest a cause", () => {
  const now = { Images: 500, Scripts: 99 };
  for (const baseline of [
    undefined,
    {},
    { Images: 0 },
    { Images: -1, Scripts: 100 },
    now,
  ]) {
    assert.equal(largestChange(now, baseline), null);
  }
});
