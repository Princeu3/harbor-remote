# Harbor privacy notice

This describes the unmodified open-source build. Distributors must review their own builds and provide an appropriate support contact.

**Connections.** Harbor has no hosted account service, advertising, tracking or analytics. The iOS app communicates with the Mac address you choose. It uses your Mac account for the Screen Sharing authentication exchange. The Mac sends its display to the device. Pointer actions and keystrokes go to the Mac. The app does not record sessions or save your password. The Mac itself, your keyboard, password manager and operating system may have their own retention and security settings.

**Saved Macs.** Saving a profile is optional. It stores the label, Tailscale IPv4 address and username in the app's local preferences. This information may be included in device backups. Use Saved Macs → Remove to delete an entry. The demo uses temporary local state.

**Browser edition.** Your own Mac hosts the optional browser bridge. It serves the viewer and forwards session bytes to its local Screen Sharing service. Browser traffic uses HTTP and WebSockets within your private VPN or loopback. Browser history, autofill, proxy services and managed devices may retain information independently. Only use a trusted installation. Do not publish the bridge.

**Other services.** Tailscale supplies the private network under its own terms. Apple may process TestFlight usage, feedback and diagnostics. Neither service is operated by the Harbor maintainers. Never post a password, network address or private screenshot to a public issue. Contact the developer identified on your TestFlight invitation for distribution and privacy questions.
