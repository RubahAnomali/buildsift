// One high-priority, main-frame-only exception for each paused hostname.
export function exactHost(hostname) {
  const safe = hostname.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  return "^https?://" + safe + "(:[0-9]+)?/";
}

export function exceptionFor(rules, hostname) {
  return rules.find(
    (rule) =>
      rule.action.type === "allowAllRequests" &&
      rule.condition.regexFilter === exactHost(hostname),
  );
}

export function toggleRules(rules, hostname) {
  const found = exceptionFor(rules, hostname);
  if (found) return { removeRuleIds: [found.id] };
  const ids = new Set(rules.map((rule) => rule.id));
  let id = 1;
  while (ids.has(id)) id++;
  return {
    addRules: [
      {
        id,
        priority: 10,
        action: { type: "allowAllRequests" },
        condition: {
          regexFilter: exactHost(hostname),
          resourceTypes: ["main_frame"],
        },
      },
    ],
  };
}

// The global pause is independent of per-host preferences and survives updates.
const PAUSE = 1000000;
export function globallyEnabled(rules) {
  return !rules.some((rule) => rule.id === PAUSE);
}

export function toggleGlobal(rules) {
  return globallyEnabled(rules)
    ? {
        addRules: [
          {
            id: PAUSE,
            priority: 100,
            action: { type: "allow" },
            condition: {
              domainType: "thirdParty",
              excludedResourceTypes: ["main_frame"],
            },
          },
        ],
      }
    : { removeRuleIds: [PAUSE] };
}
