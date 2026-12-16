# Publish Harbor with your Apple Developer team

The uploader signs with their own team and manages the App Store Connect record. Nobody needs to share an Apple password, private key, certificate, provisioning profile, Mac login or Tailscale invitation with the repository owner.

## 1. Run the demo first

Use a Mac with a current Xcode installation, an active Apple Developer Program team and App Store Connect access. Clone the whole repository.

```sh
git clone https://github.com/Princeu3/harbor-remote.git
cd harbor-remote
open iOS/Harbor.xcodeproj
```

Choose the **Harbor** scheme and an iPhone simulator. Run and tap **Try the demo**. Test the Dock, keyboard, Spotlight, Trackpad, View only and Disconnect. The demo is entirely local. Test a real connection to a Mac you control before release. See the [live checklist](#live-checklist).

## 2. Configure signing locally

Choose a unique reverse-DNS bundle ID under your control. The checked-in org.example identifier is for simulator development. In the repository root, replace the example arguments with your own values.

```sh
./tools/configure-signing.sh YOURTEAMID com.yourdomain.harborremote 3
open iOS/Harbor.xcodeproj
```

The script writes only iOS/Local.xcconfig, ignored by Git. It replaces any earlier local overrides. The first argument is the 10-character Apple Team ID. The last is the build number. Increase it for each subsequent upload. In Xcode check the app target’s **Signing & Capabilities** for your team, unique ID and automatic signing. If you change these directly in Xcode, keep account-specific project edits local.

Build a test installation on a physical device. Resolve signing or agreement prompts in Xcode. To check unsigned packaging separately, run `./tools/check-archive.sh` from the root. No Node dependencies or XcodeGen installation are required for a stock iOS build.

## 3. Create the record and upload

1. Register the exact bundle ID through automatic signing or the Apple developer portal. In [App Store Connect](https://appstoreconnect.apple.com/apps) choose Apps → + → New App. Choose iOS, an available name, language, the matching bundle ID and your own SKU. Ask the team’s Account Holder or App Manager for help if you cannot [create an app record](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app).
2. In Xcode select a generic iOS device destination, then Product → Archive. In Organizer validate the signed archive and choose Distribute App → App Store Connect → Upload. For public or other external testing use normal App Store Connect distribution. An internal-only build cannot be offered to external testers. See [Apple’s upload guide](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds).
3. Wait for processing. Resolve any missing compliance disclosures. The bundled JavaScript performs Apple Remote Desktop authentication and includes cryptographic code outside Apple's system frameworks, including DH, MD5 and AES. Review [Apple’s export questionnaire](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance) for the actual build and territories. No exemption is asserted in Info.plist.
4. Under TestFlight provide a feedback email, test description, contact details and review notes. Confirm the [privacy statement](PRIVACY.md) and [Apple privacy disclosures](https://developer.apple.com/app-store/app-privacy-details/) match your distribution. Supply contact and policy URLs you control. Review Apple’s [remote desktop client guidelines](https://developer.apple.com/app-store/review/guidelines/) before submission.
5. Create a testing group, add the build and invite testers. For friends outside your developer team, use external testing. Submit for Beta App Review when requested. After approval, invite by email or enable a public TestFlight link. Send the invite link to users, never credentials for a production machine.

[TestFlight builds](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/) expire after 90 days. Upload a new build before expiry. For continuing general availability, separately submit a reviewed App Store release and choose the free price.

## Sample beta description

Harbor lets you control your own Mac over a private Tailscale connection. Try the offline desktop or connect with your Mac account. Please test precision taps, opening Dock apps, Spotlight search, keyboard shortcuts, rotating the device, and reconnecting after a network change. Report device and OS versions with steps to reproduce. Omit credentials, network addresses and private screen content.

## Sample review notes

Harbor mirrors the entire desktop of a user-authorized Mac. It has no Harbor account or developer-hosted desktop. Tap Try the demo on the opening screen without entering credentials. Tap Dock, open Notes, tap Keyboard and type. Tap Spotlight, type Mail and press Go. Toggle Trackpad and View only, then Disconnect. The demo is an offline simulation. A live session needs the reviewer’s authorized Mac with Screen Sharing enabled and a Tailscale client on both devices.

If Apple requests more access, arrange an isolated, authorized test setup through the private App Review channel. The demo alone does not guarantee approval.

## Live checklist

- [ ] New installation shows blank fields. Test two user-owned Macs or accounts. Save and forget an entry.
- [ ] Verify a real Mac login on Wi-Fi and cellular with Tailscale connected. Test both iPhone and iPad before claiming device coverage.
- [ ] Confirm profile selection never restores a password. Verify backgrounding closes the connection.
- [ ] Verify Dock taps, keyboard layout, Spotlight, View only and disconnect on a real desktop.
- [ ] Check the app icon, screenshots, support contact, privacy policy and third-party notices. Confirm the archive belongs to your team and has a fresh build number.
