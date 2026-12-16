import Foundation

/// A destination can only be an IPv4 literal in the Tailscale CGNAT range.
/// This checks syntax and scope. The user still verifies the VPN and peer.
struct MacAddress {
    static func accepts(_ value: String) -> Bool {
        let octets = value.split(separator: ".", omittingEmptySubsequences: false)
        guard octets.count == 4, octets[0] == "100",
              let subnet = UInt8(octets[1]), (64...127).contains(subnet) else { return false }
        return octets.allSatisfy { part in
            guard let number = UInt8(part) else { return false }
            return String(number) == part
        }
    }
}
