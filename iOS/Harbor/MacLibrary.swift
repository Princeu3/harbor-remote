import Foundation

/// The only persistent values are these three opt-in profile fields.
struct MacLibrary {
    private let key = "savedMacs.v1"
    private let store = UserDefaults.standard

    var profiles: [[String: String]] {
        store.array(forKey: key) as? [[String: String]] ?? []
    }

    func update(_ message: [String: Any], deleting: Bool) {
        guard let host = message["host"] as? String, MacAddress.accepts(host),
              let user = message["username"] as? String, !user.isEmpty,
              user.utf8.count <= 63 else { return }
        var next = profiles.filter { $0["host"] != host || $0["username"] != user }
        if !deleting {
            guard let name = message["label"] as? String, !name.isEmpty, name.count <= 42 else { return }
            next.insert(["host":host, "username":user, "label":name], at:0)
        }
        store.set(next, forKey:key)
    }
}
