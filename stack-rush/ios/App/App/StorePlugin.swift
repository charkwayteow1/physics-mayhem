import Capacitor
import StoreKit

/// Capacitor's view controller, plus the game's own StoreKit bridge.
class GameViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(StorePlugin())
    }
}

/// One-time purchases through StoreKit 2. Apple signs every transaction and StoreKit checks the
/// signature on the device, so the game needs no server. The rules are in src/store.js.
@objc(StorePlugin)
class StorePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "StorePlugin"
    let jsName = "Store"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "owned", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise)
    ]
    private var updates: Task<Void, Never>?

    /// Refunds, approvals from a parent and purchases on another device arrive here, at any time.
    override func load() {
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let transaction) = result { await transaction.finish() }
                self?.notifyListeners("owned", data: ["ids": await Self.ownedIds()])
            }
        }
    }

    deinit { updates?.cancel() }

    /// Everything bought and not refunded. Works offline.
    private static func ownedIds() async -> [String] {
        var ids: [String] = []
        for await result in Transaction.currentEntitlements {
            if case .verified(let transaction) = result, transaction.revocationDate == nil { ids.append(transaction.productID) }
        }
        return ids
    }

    @objc func products(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        Task {
            do {
                let products = try await Product.products(for: ids)
                call.resolve(["products": products.map { ["id": $0.id, "price": $0.displayPrice] }])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func owned(_ call: CAPPluginCall) {
        Task { call.resolve(["ids": await Self.ownedIds()]) }
    }

    @objc func buy(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("No product id") }
        Task { @MainActor in
            do {
                guard let product = try await Product.products(for: [id]).first else { return call.reject("Unknown product") }
                var status = "cancelled"
                switch try await product.purchase() {
                case .success(.verified(let transaction)):
                    await transaction.finish()
                    status = "bought"
                case .success(.unverified(_, let why)):
                    return call.reject("Apple's signature did not check out: \(why.localizedDescription)")
                case .pending:
                    status = "pending"
                default:
                    break
                }
                call.resolve(["status": status, "ids": await Self.ownedIds()])
            } catch StoreKitError.userCancelled {
                call.resolve(["status": "cancelled", "ids": await Self.ownedIds()])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// Asks Apple again, which may show a sign-in prompt, so only ever from the Restore button.
    @objc func restore(_ call: CAPPluginCall) {
        Task {
            var status = "done"
            do {
                try await AppStore.sync()
            } catch StoreKitError.userCancelled {
                status = "cancelled"
            } catch {
                return call.reject(error.localizedDescription)
            }
            call.resolve(["status": status, "ids": await Self.ownedIds()])
        }
    }
}
