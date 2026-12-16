# Harbor Remote

Control a Mac from an iPhone or iPad using macOS Screen Sharing over Tailscale. Harbor is free to use, with no Harbor account, subscription or analytics. The iOS app connects directly to your Mac. You supply your own Mac, private network and Mac login.

[**Publish a TestFlight build**](TESTFLIGHT.md) · [Set up the optional browser client](Bridge/README.md) · [Private Railway backup](Railway/README.md) · [Privacy](PRIVACY.md) · [Contribute](CONTRIBUTING.md)

<p align="center">
  <img src="docs/iphone.png" width="285" alt="Harbor asking for a Mac address and credentials">
  &nbsp;&nbsp;
  <img src="docs/dock.png" width="285" alt="Magnified Dock showing apps in Harbor’s offline demo">
</p>

## iPhone and iPad

Harbor 2.1 targets both in one app. Distributors should use the [universal TestFlight checklist](TESTFLIGHT.md#required-release-coverage-for-iphone-and-ipad) and verify the same build on both devices.

![Harbor on an iPad in landscape, showing the offline practice desktop](docs/ipad.png)

## Try it in Xcode

1. Clone or download the **whole repository**. The Xcode project includes the adjacent Web folder.
2. Open **iOS/Harbor.xcodeproj** in Xcode. Select Harbor and an iOS 17 or newer simulator. Press Run.
3. Tap **Try the demo**. Use Dock to open Notes. Tap Keyboard and type. Tap Spotlight, search for Mail and press Return. The practice desktop runs offline.

The viewer is already bundled. You only need Node if you want to edit it, run the browser tests or host the optional bridge. The project supports iPhone and iPad. For a physical device, select your own team and a unique bundle ID. For distribution, follow [TESTFLIGHT.md](TESTFLIGHT.md). A public source repository does not provide a signed App Store installation.

## Connect your own Mac

1. On the Mac go to **System Settings → General → Sharing → Screen Sharing**. Open its details and allow your Mac account. You can limit access to specific users. See [Apple’s Screen Sharing guide](https://support.apple.com/guide/mac-help/turn-screen-sharing-on-or-off-mh11848/mac).
2. Install [Tailscale](https://tailscale.com/download) on both devices. Sign in to your network. Verify the Mac is online and policy permits the phone to reach TCP 5900 on the Mac.
3. Copy the Mac’s **Tailscale IPv4 address**. In Harbor enter it, your local Mac username and your Mac login password. Use the credentials for the remote Mac, never your Tailscale or Apple Account password. Tap Connect.
4. Optionally use **Saved Macs** to keep a label, address and username on your device. Select an entry to fill the form. Remove it to forget the profile. Harbor never saves your password.
5. Disconnect when done. The native client also closes the connection on backgrounding.

**Verify your destination first.** Harbor checks IPv4 format and the 100.64.0.0/10 range. It cannot verify that a VPN is active or that the address belongs to your Mac. Use a trusted Tailscale connection and confirm the peer. The Screen Sharing stream relies on the private network for transport protection. Never expose Screen Sharing or the web bridge to the public internet. Each user connects independently. Installing Harbor does not grant access to another user’s Mac.

## Optional browser backups

Use the [local bridge](Bridge/README.md) on your Mac or host [your own private Railway backup](Railway/README.md). The Railway service works independently of the local web bridge. It needs your Mac online with Tailscale and Screen Sharing enabled. Each installation has its own device allowlist. Railway hosting can cost money.

## Controls

| Task | Action |
| --- | --- |
| Full screen | Tap the four corners to hide the bars. Drag the floating controls to any corner. Tap the inward corners to restore the bars. |
| Fit or Fill | Fit keeps every edge visible. Fill covers the window and crops the edges. A wider layout also offers 1:1 for one Mac pixel per screen point. |
| Zoom and pan | Pinch or use − and +. Drag with one finger when enlarged. Tap to click, use two fingers to scroll. With Trackpad on, one finger moves the pointer. |
| Open an app | Tap Dock. Select the edge that matches your Mac. Swipe the live strip and tap an icon. Wider includes more of the screen. |
| Search | Tap Spotlight, type a name and press Go. The Mac must use Command-Space for Spotlight. |
| Point precisely | Tap Trackpad. Slide a finger to move, tap to click and scroll with two fingers. Tap Trackpad again for direct input. |
| Send shortcuts | Tap Keyboard. Swipe the keys for arrows, Find, Address, Copy, Paste and Undo. Paste uses the Mac clipboard. |
| Navigate | More includes mouse panning, recenter, right-click and app switching. |
| Observe | View only blocks remote input. The Mac’s physical screen can remain visible to others. |

![Harbor practice desktop in landscape](docs/practice.png)

## Limits and troubleshooting

- This is a beta Mac desktop client. It uses Apple Remote Desktop authentication type 30 on TCP 5900. It accepts Tailscale IPv4 literals only. No generic VNC password, public host, DNS name or SSH mode is supported.
- If the Mac is unreachable, check Tailscale on both devices, the Mac’s sleep and login state, Screen Sharing permissions and network policy. After a FileVault restart, an initial unlock may be needed.
- If sign-in fails, verify your local Mac account and sharing permissions. Each credential must fit in 63 UTF-8 bytes for this authentication method.
- The Dock tool magnifies a live screen region. Reveal a hidden Dock first. Side Docks appear rotated in the strip. Display arrangements can affect alignment.
- No audio, file transfer, privacy curtain, unattended configuration or remote wake. Demo apps simulate input and do not access real files or accounts.
- Validation covers offline RFB fixtures, web controls, iPhone and iPad simulators and unsigned iOS packaging. Live-device acceptance remains a release step.

## Project and licensing

Original Harbor code and artwork are available under the [MIT license](LICENSE). The bundled viewer includes [noVNC 1.7.0](https://github.com/novnc/noVNC/tree/v1.7.0) under MPL 2.0, pako and other separately licensed components. See [notices](Client/NOTICE.txt) and the reproducible [build and modifications](Client/build.mjs). The local browser relay uses [ws](https://github.com/websockets/ws). The optional Railway service uses [tsnet](https://github.com/tailscale/tailscale) and [coder/websocket](https://github.com/coder/websocket) under their own licenses. See the [Go dependencies](Railway/go.mod). Third-party names belong to their owners. Harbor is an independent project.
