import Foundation
@main
struct AddressTests {
    static func main() {
        for host in ["100.64.0.1", "100.127.255.254"] {
            precondition(MacAddress.accepts(host))
        }
        for host in ["", "100.64.01.0", "100.128.0.1", "100.63.255.255", "100.80.0.299", "100.80.0.1:80", "127.0.0.1", "example.com"] {
            precondition(!MacAddress.accepts(host))
        }
        print("PASS Swift IPv4 validation")
    }
}
