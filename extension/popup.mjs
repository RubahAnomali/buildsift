import { skipAvailableAd } from "./player.mjs";
import {
  category,
  largestChange,
  readPage,
  summarize,
  pageKey,
  size,
  difference,
} from "./measure.mjs";
import {
  exceptionFor,
  toggleRules,
  toggleGlobal,
  globallyEnabled,
} from "./blocking.mjs";

const $ = (id) => document.getElementById(id);
const api = globalThis.browser ?? chrome;
const dnr = api.declarativeNetRequest;
const colors = {
  Images: "#207859",
  Scripts: "#568bd6",
  Media: "#9653af",
  "Fonts & CSS": "#b95c30",
  Other: "#e29351",
};
let page, stats, key, tabId;
let privateTab = true;
let saving = false;

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderSizes() {
  $("size").textContent = stats.bytes ? size(stats.bytes) : "No size reported";
  $("summary").textContent =
    "Measured transfers \u00b7 " +
    stats.files.length +
    (stats.files.length === 1 ? " request" : " requests");
  $("groups").replaceChildren();
  $("bar").replaceChildren();
  Object.entries(stats.groups).forEach(([title, bytes]) => {
    if (!bytes) return;
    const row = element("div");
    row.className = "category";
    const dot = element("i");
    const segment = element("div");
    dot.style.background = segment.style.background = colors[title];
    segment.style.width = (100 * bytes) / stats.bytes + "%";
    $("bar").append(segment);
    row.append(dot, element("span", title), element("b", size(bytes)));
    $("groups").append(row);
  });

  const notes = [];
  if (page.loading) notes.push("Still loading. Check again shortly.");
  if (stats.cached) notes.push(stats.cached + " cached.");
  if (stats.hidden) notes.push(stats.hidden + " with size unavailable.");
  $("note").textContent = notes.join(" ");
  $("largest").hidden = !stats.files.length;
  $("files").replaceChildren();
  const top = stats.files.slice(0, 5);
  $("fileHost").textContent = page.host;
  $("measured").textContent =
    "Top " +
    top.length +
    " of " +
    stats.files.length +
    (stats.files.length === 1 ? " measured request" : " measured requests");
  for (const file of top) {
    const row = element("li");
    row.style.setProperty("--category", colors[category(file)]);
    const label = element("div");
    const name = element("span", file.name);
    name.title = file.name;
    name.dir = "auto";
    label.append(name, element("small", file.source));
    row.append(label, element("b", size(file.bytes)));
    $("files").append(row);
  }
}

async function renderComparison() {
  $("comparison").hidden = privateTab;
  $("clear").hidden = true;
  if (privateTab) return;
  const { saved } = await api.storage.local.get("saved");
  const same = saved?.key === key;
  const biggest =
    same && stats.bytes ? largestChange(stats.groups, saved.groups) : null;
  $("driver").hidden = !biggest;
  $("driver").textContent = biggest
    ? biggest.title +
      " changed most (" +
      size(Math.abs(biggest.delta)) +
      (biggest.delta > 0 ? " more)" : " less)")
    : "";
  $("clear").hidden = !saved;
  $("save").disabled = !stats.bytes || page.loading;
  $("save").textContent = saved ? "Replace size" : "Save size";
  $("change").textContent =
    same && stats.bytes
      ? difference(stats.bytes, saved.bytes) +
        " vs " +
        size(saved.bytes) +
        " saved"
      : saved && !same
        ? "One other page saved"
        : "Save for your next visit";
}

function renderSwitch(rules) {
  const active = globallyEnabled(rules);
  $("global").textContent = active ? "On" : "Off";
  $("global").setAttribute("aria-checked", String(active));
  $("master").hidden = false;
  if (!page) return;
  $("blocking").disabled = !active || privateTab;
  const sitePaused = Boolean(exceptionFor(rules, page.host));
  const enabled = active && !sitePaused;
  $("shield").classList.toggle("paused", !enabled);
  $("paused").hidden = enabled;
  $("matches").hidden = !enabled;
  $("pauseTitle").textContent = active
    ? "Paused on this site"
    : "All sites paused";
  $("preference").textContent = active
    ? "Blocking stays on elsewhere."
    : sitePaused
      ? "This site will stay paused when you resume."
      : "This site will resume with ad blocking.";
  $("skip").disabled = !enabled;
  $("blocking").textContent = enabled ? "On" : "Off";
  $("blocking").setAttribute("aria-checked", String(enabled));
}

async function refresh() {
  $("global").disabled = $("refresh").disabled = true;
  $("status").textContent = "Checking this page…";
  const main = document.querySelector("main");
  main.hidden = true;
  try {
    page = null;
    key = null;
    $("privateNote").hidden = true;
    renderSwitch(await dnr.getDynamicRules());
    const [tab] = await api.tabs.query({
      active: true,
      currentWindow: true,
    });
    privateTab =
      tab.incognito === true || api.extension?.inIncognitoContext === true;
    $("privateNote").hidden = !privateTab;
    const [result] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: readPage,
    });
    if (!result?.result) throw new Error("No HTTP page");
    page = result.result;
    tabId = tab.id;
    const youtube = [
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
    ].includes(page.host);
    $("player").hidden =
      !youtube &&
      page.host !== "open.spotify.com" &&
      !tab.audible &&
      !tab.mutedInfo?.muted;
    $("skip").hidden = !youtube;
    $("feedback").textContent = "";
    renderMute(tab);
    $("host").textContent = page.host;
    renderSwitch(await dnr.getDynamicRules());
    try {
      const matches = await dnr.getMatchedRules({
        tabId: tab.id,
        minTimeStamp: Math.floor(page.started),
      });
      const count = matches.rulesMatchedInfo.filter(
        (m) => m.rule.rulesetId === "ads",
      ).length;
      $("matches").textContent =
        count + (count === 1 ? " request blocked" : " requests blocked");
    } catch {
      $("matches").textContent = "Request count unavailable";
    }
    stats = summarize(page.items);
    renderSizes();
    if (!privateTab) key = await pageKey(page.page);
    await renderComparison();
    main.hidden = false;
    $("status").textContent = "";
  } catch {
    $("status").textContent =
      "Open a regular website and click BuildSift again. Browser settings and extension stores restrict access.";
  } finally {
    $("global").disabled = $("refresh").disabled = false;
  }
}

async function changeBlocking(global) {
  if (!global && (!page || privateTab)) return;
  $("global").disabled = $("blocking").disabled = $("refresh").disabled = true;
  try {
    const rules = await dnr.getDynamicRules();
    await dnr.updateDynamicRules(
      global ? toggleGlobal(rules) : toggleRules(rules, page.host),
    );
    renderSwitch(await dnr.getDynamicRules());
    $("reload").hidden = false;
  } catch {
    $("status").textContent = "Could not update ad blocking. Try again.";
  } finally {
    $("global").disabled = $("refresh").disabled = false;
    $("blocking").disabled =
      privateTab || $("global").getAttribute("aria-checked") === "false";
  }
}

function renderMute(tab) {
  $("mute").textContent = tab.mutedInfo?.muted ? "Unmute tab" : "Mute tab";
}

$("mute").onclick = async () => {
  $("mute").disabled = true;
  try {
    const tab = await api.tabs.get(tabId);
    const updated = await api.tabs.update(tabId, {
      muted: !tab.mutedInfo?.muted,
    });
    renderMute(updated);
    $("feedback").textContent = updated.mutedInfo?.muted
      ? "All sound in this tab stays muted until you unmute it."
      : "Tab unmuted.";
  } catch {
    $("feedback").textContent = "Use the browser tab menu to change sound.";
  } finally {
    $("mute").disabled = false;
  }
};

$("skip").onclick = async () => {
  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId },
      func: skipAvailableAd,
    });
    $("feedback").textContent = result?.result
      ? "Pressed the Skip Ad button."
      : "No available Skip Ad button. Try again when it appears.";
  } catch {
    $("feedback").textContent = "Could not reach the player.";
  }
};

async function updateSaved(remove) {
  if (privateTab || !key || saving) return;
  if (!remove && (!stats.bytes || page.loading)) return;
  saving = true;
  $("save").disabled = $("clear").disabled = $("refresh").disabled = true;
  try {
    if (remove) await api.storage.local.remove("saved");
    else
      await api.storage.local.set({
        saved: { key, bytes: stats.bytes, groups: stats.groups },
      });
    await renderComparison();
  } catch {
    $("status").textContent = "Could not update the saved size on this device.";
  } finally {
    saving = false;
    $("save").disabled = !stats.bytes || page.loading;
    $("clear").disabled = $("refresh").disabled = false;
    $("save").focus();
  }
}

function showDownloads(open) {
  $("largest").setAttribute("aria-expanded", String(open));
  $("overview").hidden = open;
  $("downloads").hidden = !open;
  $(open ? "back" : "largest").focus();
}
$("largest").onclick = () => showDownloads(true);
$("back").onclick = () => showDownloads(false);
$("global").onclick = () => changeBlocking(true);
$("blocking").onclick = () => changeBlocking(false);
$("refresh").onclick = refresh;
$("save").onclick = () => updateSaved(false);
$("clear").onclick = () => updateSaved(true);
refresh();
