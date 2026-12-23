import Capacitor
import StoreKit
import UIKit

/// The one-time "full game" purchase, using StoreKit 2. The web side is lib/store.ts.
///
/// Test mode: a Debug build that can't find the product (no App Store Connect record, no
/// StoreKit configuration) offers a pretend purchase instead, so the flow can be tried
/// without an Apple account. It is compiled out of Release builds.
@objc(StorePlugin)
public class StorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StorePlugin"
    public let jsName = "Store"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resetTest", returnType: CAPPluginReturnPromise)
    ]

    static let productID = "dev.zaney.paintpour.full"
    private var updates: Task<Void, Never>?

    override public func load() {
        // Purchases that finish outside buy(): Ask to Buy approvals, refunds, other devices.
        updates = Task { [weak self] in
            for await update in Transaction.updates {
                if case .verified(let transaction) = update { await transaction.finish() }
                guard let self else { return }
                self.notifyListeners("change", data: ["unlocked": await Self.owned()])
            }
        }
    }

    deinit { updates?.cancel() }

    @objc func status(_ call: CAPPluginCall) {
        Task {
            async let found = Self.product()
            async let ownership = Self.ownedOrUnknown()
            let (product, real) = await (found, ownership)
            #if DEBUG
            if product == nil && real != true {
                call.resolve(["unlocked": Self.testOwned, "price": "£3.99", "testMode": true])
                return
            }
            #endif
            // With no answer about ownership, "unlocked" is left out and the web side keeps
            // what it remembered, so a paying player is never locked out by a slow App Store.
            var result: [String: Any] = ["testMode": false]
            if let real { result["unlocked"] = real }
            if let product { result["price"] = product.displayPrice }
            call.resolve(result)
        }
    }

    @objc func buy(_ call: CAPPluginCall) {
        Task {
            do {
                guard let product = await Self.product() else {
                    #if DEBUG
                    await self.testBuy(call)
                    #else
                    call.resolve(["result": "unavailable"])
                    #endif
                    return
                }
                switch try await product.purchase() {
                case .success(.verified(let transaction)):
                    await transaction.finish()
                    call.resolve(["result": "purchased"])
                case .success(.unverified):
                    call.resolve(["result": "failed"])
                case .pending:
                    call.resolve(["result": "pending"])
                case .userCancelled:
                    call.resolve(["result": "cancelled"])
                @unknown default:
                    call.resolve(["result": "failed"])
                }
            } catch {
                call.resolve(["result": "failed"])
            }
        }
    }

    /// Asks the App Store to refresh, which can show a sign-in sheet, so only on request.
    @objc func restore(_ call: CAPPluginCall) {
        Task {
            #if DEBUG
            if await Self.product() == nil {
                call.resolve(["unlocked": Self.testOwned])
                return
            }
            #endif
            do {
                try await AppStore.sync()
                guard let real = await Self.ownedOrUnknown() else {
                    call.reject("The App Store did not answer")
                    return
                }
                call.resolve(["unlocked": real])
            } catch StoreKitError.userCancelled {
                var result: [String: Any] = ["cancelled": true]
                if let real = await Self.ownedOrUnknown() { result["unlocked"] = real }
                call.resolve(result)
            } catch {
                call.reject("The App Store could not be reached")
            }
        }
    }

    @objc func resetTest(_ call: CAPPluginCall) {
        #if DEBUG
        Self.testOwned = false
        #endif
        call.resolve()
    }

    /// StoreKit can leave these two questions unanswered for good (seen on a freshly set up
    /// iPad simulator), which would leave the unlock screen's buttons greyed out.
    private static func product() async -> Product? {
        await answer(within: 15) { try? await Product.products(for: [productID]).first } ?? nil
    }

    private static func ownedOrUnknown() async -> Bool? {
        await answer(within: 8) { await owned() }
    }

    /// The result of `work`, or nil once the time is up, even if `work` ignores cancellation.
    private static func answer<T: Sendable>(
        within seconds: UInt64, _ work: @escaping @Sendable () async -> T
    ) async -> T? {
        let (stream, continuation) = AsyncStream.makeStream(of: T?.self)
        let task = Task { continuation.yield(await work()) }
        let timer = Task {
            try? await Task.sleep(nanoseconds: seconds * 1_000_000_000)
            continuation.yield(nil)
        }
        defer { task.cancel(); timer.cancel() }
        for await first in stream { return first }
        return nil
    }

    private static func owned() async -> Bool {
        for await entitlement in Transaction.currentEntitlements {
            if case .verified(let transaction) = entitlement,
               transaction.productID == productID, transaction.revocationDate == nil {
                return true
            }
        }
        return false
    }

    #if DEBUG
    private static var testOwned: Bool {
        get { UserDefaults.standard.bool(forKey: "storeTestOwned") }
        set { UserDefaults.standard.set(newValue, forKey: "storeTestOwned") }
    }

    @MainActor private func testBuy(_ call: CAPPluginCall) {
        let alert = UIAlertController(
            title: "Test purchase",
            message: "This is a test build. Nothing is charged.",
            preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in
            call.resolve(["result": "cancelled"])
        })
        alert.addAction(UIAlertAction(title: "Buy", style: .default) { _ in
            Self.testOwned = true
            call.resolve(["result": "purchased"])
        })
        bridge?.viewController?.present(alert, animated: true)
    }
    #endif
}
