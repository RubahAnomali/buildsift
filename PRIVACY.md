# BuildSift privacy policy

Effective December 15, 2026 · Desktop extensions 0.3.0 and 0.3.1

BuildSift filters requests to selected ad networks and lets you check page transfers in your browser. It requires no account. BuildSift does not send personal information or browsing data to the developer or to a separate analytics or advertising service. The extension has no server, analytics SDK or remote filter downloads.

## When you browse

The browser checks network requests against rules shipped in the extension. It stores the master setting and any paused hostnames in its local filtering rules. A paused site remains an exception until you enable blocking for that hostname again or remove the extension. To remove an exception, turn global blocking on, visit that site in a regular window and turn **On this site** on.

## When you open the popup

BuildSift uses temporary access to the active tab to read the page origin and path, resource filenames and source hostnames, browser-reported transfer sizes, timing information and tab audio state. Where available, the browser also provides rule matches for the tab. BuildSift uses these details to display the current site, blocking status and page transfer summary. Closing the popup discards its working copy of those details.

**Save size** stores one comparison on the device. It contains a SHA-256 hash of the page origin and path, measured bytes and byte counts by file type. The hash excludes query strings and fragments. A known page address can still be matched to its hash. BuildSift does not save individual filenames in the comparison. **Replace size** overwrites it. **Forget saved size** deletes it.

In a private window, if the browser allows the extension to run, BuildSift disables site preference changes and does not read or save comparisons. Existing browser filtering rules still apply. The global switch affects all windows.

## Optional playback actions

The popup can mute or unmute the selected tab. When you choose **Use Skip Ad**, BuildSift looks for an available skip button in the YouTube player and presses it if present. BuildSift does not record audio, video or keystrokes.

## Control and contact

Removing the extension clears its local extension storage and rules. Browser and website data outside the extension are governed by their own settings. Information accessed by BuildSift is used solely for the user-facing features described above. BuildSift does not sell it, share it with data brokers or use it for personalized advertising or credit decisions.

Questions and problems can be reported through [BuildSift support](https://github.com/RubahAnomali/buildsift/issues). The tracker is public. Leave out private page addresses, credentials, account information and browsing details.
