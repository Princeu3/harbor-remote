# Harbor privacy notice

This describes the unmodified open-source build. Distributors must review their own builds and provide an appropriate support contact.

**Connections.** Harbor has no hosted account service, advertising, tracking or analytics. The iOS app communicates with the Mac address you choose. It uses your Mac account for the Screen Sharing authentication exchange. The Mac sends its display to the device. Pointer actions and keystrokes go to the Mac. The app does not record sessions or save your password. The Mac itself, your keyboard, password manager and operating system may have their own retention and security settings.

**Saved Macs.** Saving a profile is optional. It stores the label, Tailscale IPv4 address and username in the app's local preferences. This information may be included in device backups. Use Saved Macs → Remove to delete an entry. The demo uses temporary local state.

**Browser edition.** Your own Mac hosts the optional browser bridge. It serves the viewer and forwards session bytes to its local Screen Sharing service. Browser traffic uses HTTP and WebSockets within your private VPN or loopback. Browser history, autofill, proxy services and managed devices may retain information independently. Only use a trusted installation. Do not publish the bridge.

**Optional private Railway deployment.** If you choose this alternative, your own Railway service hosts the viewer and relays the desktop stream between two private Tailscale connections. This is not end-to-end encryption between the browser and Mac. The relay processes input and screen data in memory. It does not record the session or store the Mac password. It keeps its Tailscale identity on a persistent volume. The deployment settings contain the selected devices’ private addresses and IDs. Railway logs can contain sign-in links, service addresses, network metadata and connection status. Protect access to the project and revoke the node when retiring it.

**Other services.** Tailscale supplies the private network under its own terms. Apple may process TestFlight usage, feedback and diagnostics. Neither service is operated by the Harbor maintainers. Never post a password, network address or private screenshot to a public issue. Contact the developer identified on your TestFlight invitation for distribution and privacy questions.

## Choosing a connection

- Prefer the **native client** for private work. The app uses TCP inside your VPN. The IPv4 range check cannot identify a Tailscale peer or confirm that your VPN is running. Match the address in Tailscale before signing in.
- The **local web bridge** adds a browser to the trusted devices. It checks allowed source IPs, Host and Origin. Review the allowlist when a device is replaced. Use only your known bridge address while connected to the VPN.
- The **Railway backup** also requires trusting the deployment and its administrators. A modified viewer could collect a password. Use a dedicated project with strong account protection. Limit what the relay can reach using [Tailscale access controls](https://tailscale.com/docs/features/access-control). Application settings alone cannot restrict every connection a machine on your network can initiate.
- Check [Screen Sharing permissions](https://support.apple.com/guide/mac-help/mh11848/mac) separately. Allow only necessary accounts. Keep legacy VNC passwords disabled and do not forward TCP 5900 or 8787 from the internet. A private Harbor listener does not limit other access to macOS Screen Sharing.
