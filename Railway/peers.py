"""Display this Mac and only the explicitly selected Tailscale clients."""
import argparse
import ipaddress
import json
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("clients", nargs="+", help="Tailscale IPv4 addresses to allow, separated by spaces")
args = parser.parse_args()
status = json.loads(subprocess.check_output(["tailscale", "status", "--json"]))
me = status["Self"]
devices = {}
for node in [me] + list((status.get("Peer") or {}).values()):
    for address in node.get("TailscaleIPs", []):
        if ipaddress.ip_address(address) in ipaddress.ip_network("100.64.0.0/10") and node.get("ID"):
            devices[address] = node
for client in args.clients:
    if client not in devices:
        parser.error(f"{client} is not a visible Tailscale IPv4 device")
own = next((ip for ip, node in devices.items() if node is me), None)
if not own:
    parser.error("No Tailscale IPv4 found for this Mac")


def pair(ip):
    return ip + "/" + devices[ip]["ID"]


print("HARBOR_MAC=" + pair(own))
print("HARBOR_CLIENTS=" + ",".join(pair(ip) for ip in dict.fromkeys(args.clients)))
