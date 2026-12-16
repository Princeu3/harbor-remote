# Development

- **iOS** contains the SwiftUI client. The bundled WebKit page can talk to the native TCP transport only from the main local file. iOS limits connections to a numeric Tailscale-range IPv4 address and port 5900. The project includes a shared Harbor scheme. If changing project structure, update project.yml and regenerate with XcodeGen in iOS.
- **Web** holds the HTML, CSS, original artwork and generated app.js included in Xcode and served by the browser bridge.
- **Client** contains viewer code and the bundler. Do not edit Web/app.js directly. Client/build.mjs applies the noVNC adaptation at build time, including Apple authentication selection, keyboard mapping, touch tolerance, WebCrypto fallback and disabling optional WebCodecs detection. Its input source is pinned in package-lock.json.
- **Bridge** is an optional local WebSocket relay. Keep the remote target fixed to the local Mac. Do not add arbitrary host forwarding.
- **Tests** uses a synthetic RFB desktop and dummy credentials on loopback. The fixture checks protocol messages, rendering and input. It does not validate real passwords or Apple hardware.

Use Node 24, or another supported Node version at least 22.18. Run from the root.

```sh
(cd Client && npm ci --ignore-scripts && npm run build)
(cd Bridge && npm ci --ignore-scripts && npm test)
(cd Tests && npm ci --ignore-scripts && ./node_modules/.bin/playwright install --only-shell chromium webkit && npm test)
git diff --exit-code -- Web/app.js Client/NOTICE.txt
```

When intentionally editing the viewer, include regenerated files in your change before checking for drift. The Playwright installation downloads browser engines. Linux hosts may need --with-deps.

On a Mac with Xcode, also run the following.

```sh
swiftc iOS/Harbor/MacAddress.swift Tests/address.swift -o "$TMPDIR/harbor-address-check"
"$TMPDIR/harbor-address-check"
./tools/check-archive.sh
```

To test the optional Railway relay, run `./tools/package-railway.sh "$(mktemp -d)/harbor"` with the Go version in [Railway/go.mod](Railway/go.mod). The checks use a simulated desktop and require no Railway or Tailscale account. See the [private deployment guide](Railway/README.md) for live testing.

Before reporting an issue, remove all identifying information. Never commit certificates, credentials, profiles, personal machine addresses, real desktop screenshots or Local.xcconfig. Use the offline desktop for screenshots. For sensitive reports use the repository’s private vulnerability reporting feature if enabled, or contact the distributor privately.
