// Runs only after a click in the popup, in the isolated world of the active tab.
export function skipAvailableAd() {
  if (
    !["www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(
      location.hostname,
    )
  ) {
    return false;
  }
  const player = document.querySelector("#movie_player.ad-showing");
  if (!player) return false;
  const buttons = player.querySelectorAll(
    "button.ytp-skip-ad-button, button.ytp-ad-skip-button, button.ytp-ad-skip-button-modern",
  );
  // Opacity on a player overlay hides its children without being inherited.
  function hiddenByOverlay(node) {
    for (; node; node = node.parentElement) {
      if (node.inert || getComputedStyle(node).opacity === "0") return true;
    }
    return false;
  }
  for (const button of buttons) {
    if (button.disabled || button.getAttribute("aria-disabled") === "true")
      continue;
    const style = getComputedStyle(button);
    if (
      !Array.from(button.getClientRects()).some(
        (rect) => rect.width > 0 && rect.height > 0,
      ) ||
      style.visibility !== "visible" ||
      style.pointerEvents === "none" ||
      hiddenByOverlay(button)
    )
      continue;
    button.click();
    return true;
  }
  return false;
}
