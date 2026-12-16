# Private Railway browser backup

Use this when the browser bridge on your Mac might be unavailable. You get a **private Tailscale address**. Leave public networking disabled. Each person deploys their own copy, sets their own allowed devices and signs in to their own Mac.

| What is unavailable? | Does the Railway backup help? |
| --- | --- |
| iOS app expired or missing | Yes, use a browser on an allowed device. |
| Local Node bridge stopped | Yes, the backup connects to Screen Sharing directly. |
| Mac offline, asleep, waiting for FileVault unlock or disconnected from Tailscale | No. The desktop still runs on that Mac. |
| Tailscale offline on the phone | No. Both legs use Tailscale. |

The path is **your browser → Tailscale → your Railway service → Tailscale → your Mac on TCP 5900**. Harbor uses [tsnet](https://tailscale.com/docs/features/tsnet) in userspace. Its only web listener is inside the tailnet. The service checks the source IPv4 and stable Tailscale device ID, the requested host and WebSocket origin. It forwards only to one configured Mac and verifies the destination ID. The Mac authenticates its own users.

**Trust boundary.** The Railway process terminates each VPN leg. It serves the browser code and handles the screen and input stream in memory. Only use an account and infrastructure you trust. Treat anyone who can change the deployment, read its device state or control its code as a trusted administrator. For a direct connection that avoids this cloud relay, use the native client or the [local bridge](../Bridge/README.md).

## 1. Prepare a private project

Use a Mac with Screen Sharing enabled, Tailscale on the Mac and phone, the Tailscale CLI, Python 3, Go 1.27.5 or later and a signed-in [Railway CLI](https://docs.railway.com/cli). Railway hosting, storage and traffic may incur charges. Harbor has no subscription.

1. Create a dedicated private Railway project in your own workspace. Add an **empty service** named **harbor**. Use one replica and keep serverless sleeping off. Avoid automatic deployments from unreviewed commits.
2. Mount a [persistent volume](https://docs.railway.com/volumes) on that service at exactly **/data**. It stores the Tailscale node identity. The program checks the Railway mount path at startup.
3. Leave Public Networking empty. Do not add a domain, public TCP proxy, HTTP health check, Funnel, exit node or subnet routes. A normal Railway HTTP check cannot reach this listener.

## 2. Choose devices

Run this from the cloned repository on the Mac you want to control. Replace the two example addresses with the Tailscale IPv4 addresses of your browser devices. You can supply just one or add the Mac’s own address for testing.

```sh
python3 Railway/peers.py 100.64.0.2 100.64.0.3
```

The script only prints two settings. Copy them into your service's **Variables** tab. Keep the values private. No Mac password or Tailscale account password belongs in Railway.

- **HARBOR_MAC** contains the target Mac’s Tailscale IPv4 and stable device ID separated by a slash.
- **HARBOR_CLIENTS** contains comma-separated IPv4/ID pairs for the browsers you allow. An unlisted address or an ID mismatch is denied.

If managing Tailscale access rules, permit your chosen devices to reach the new node on TCP 8787 and the new node to reach only the selected Mac on TCP 5900. Restrict the node’s other network access under your tailnet policy. The application allowlist does not change your Tailscale policy. Obtain approval from your network admin before joining a work tailnet.

## 3. Package and deploy

In the repository root, run the following commands. The packaging script tests and cross-compiles the Go service. It copies only the executable, Dockerfile and four public web assets into a fresh upload directory.

```sh
upload="$(mktemp -d)/harbor"
./tools/package-railway.sh "$upload"
cd "$upload"
railway link
railway status
```

Select the dedicated project, environment and service. Verify them before uploading. Run these commands from the upload directory.

```sh
railway up --service harbor --detach
railway logs --service harbor
```

1. Open the private Tailscale sign-in URL printed in **deployment logs**. Verify the requested device name **harbor-backup** and choose the same tailnet as your Mac. Never share that link or a screenshot of it. If device approval is enabled, approve the node in Tailscale too.
2. Wait for **Harbor is ready on Tailscale only** and bookmark the exact IPv4 URL from the logs. The address is HTTP on port 8787 inside Tailscale. You can also try [harbor-backup](http://harbor-backup:8787/) if your tailnet uses MagicDNS and that name is available. Verify the node address before entering credentials.
3. From an allowed device with Tailscale connected, open the URL and try the offline demo. Then connect using your own Mac username and password. Check with an unlisted device if available. It should be denied. The server never asks for a shared Harbor account.
4. Close the log stream with Control-C. The deployment keeps running. On startup it checks for a Screen Sharing greeting once when the selected Mac appears online. This check supplies no credentials.

## Maintenance

- **No login URL**. Check the deployment logs, volume mount and variables. A previously registered node reuses the identity on the volume. For a stale sign-in link, restart the service and use the latest link. Check device approval and key expiry in Tailscale.
- **Forbidden**. Use the exact URL in the logs and recheck the browser device's address and ID against HARBOR_CLIENTS. Re-enrolling or replacing a device can require new settings.
- **The page loads but the desktop does not**. Confirm Screen Sharing is on, your Mac is online in Tailscale and network policy allows the Railway node to reach the Mac. Recheck HARBOR_MAC. This option cannot unlock FileVault after power loss.
- **Update**. Review changes, repeat the package step in a fresh directory and redeploy to the same service and volume. Keep one replica.
- **Remove**. Stop the service, revoke the node in the Tailscale admin console and remove any dedicated access rules. Delete the project and its volume when you no longer need the identity or deployment. Removing an allowlist entry requires redeploying the service to apply the new configuration.
