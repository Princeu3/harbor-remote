# Optional browser backup

For an independent Tailscale-only relay, see the [private Railway backup](../Railway/README.md).

The iOS app connects directly. The bridge is for a browser and runs on the Mac you want to control. It forwards only to that Mac’s loopback Screen Sharing service at TCP 5900. There is no public Harbor server.

## Local test

With Node 22.18 or newer (24 LTS recommended), run these commands from the repository root.

```sh
cd Bridge
npm ci --ignore-scripts
npm test
npm start
```

Visit http://127.0.0.1:8787/ and select **Try the demo**. Stop with Control-C. A local connection to the machine you are already using can mirror the browser itself.

## Private access from your phone

Verify the Mac and phone are connected to Tailscale. In the Bridge directory replace both placeholders with their actual Tailscale IPv4 addresses. HARBOR_ALLOW accepts comma-separated client addresses.

```sh
HARBOR_BIND='MAC_TAILSCALE_IPV4' HARBOR_ALLOW='PHONE_TAILSCALE_IPV4' npm run tailscale
```

Open the exact URL printed by the bridge from the permitted device. Enter that Mac’s account name and password. The web edition has no client-selectable destination. Closing the Terminal process stops the bridge.

**Network boundary.** Default startup listens only on 127.0.0.1. Private mode requires a Tailscale-range address and explicit client list. The bridge verifies source IPv4, Host and WebSocket Origin. Address checks do not authenticate the network. Verify both devices and check [Tailscale access rules](https://tailscale.com/docs/how-to/connect-to-devices) before connecting. The VPN protects the underlying HTTP and WebSocket traffic. No TLS certificate is provided. Never forward TCP 8787 or 5900, deploy this service to a public host, or place it behind a forwarding proxy.

This optional command runs in the foreground. No startup service, personal network settings or signing jobs are installed by this repository.
