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
  for (const button of buttons) {
    if (button.disabled || button.getAttribute("aria-disabled") === "true")
      continue;
    const style = getComputedStyle(button);
    if (
      !button.getClientRects().length ||
      style.visibility !== "visible" ||
      style.opacity === "0" ||
      style.pointerEvents === "none"
    )
      continue;
    button.click();
    return true;
  }
  return false;
}
