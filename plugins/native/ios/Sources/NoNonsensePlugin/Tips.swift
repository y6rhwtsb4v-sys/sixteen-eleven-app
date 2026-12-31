import Foundation
import UIKit
import Capacitor
import StoreKit

/// Three optional tips, sold by the App Store. A tip unlocks nothing; nothing is stored or sent.
enum Tips {
    static let ids = ["banana", "coffee", "burrito"].map { "com.tyrellpowe.nononsensecal.tip.\($0)" }
    static let timeout: UInt64 = 10_000_000_000 // nanoseconds

    /// The tips the store knows, in our order, priced in its own words.
    static func list(_ products: [Product]) -> [[String: String]] {
        ids.compactMap { id in
            products.first { $0.id == id }.map { ["id": id, "price": $0.displayPrice] }
        }
    }
}

/// Answers the call once: with the prices, or with nothing when time runs out.
@MainActor
private final class TipsReply {
    private var call: CAPPluginCall?
    init(_ call: CAPPluginCall) { self.call = call }

    func send(_ tips: [[String: String]]) {
        call?.resolve(["tips": tips])
        call = nil
    }
}

extension NoNonsensePlugin {
    @objc func tips(_ call: CAPPluginCall) {
        Task { @MainActor in
            let reply = TipsReply(call)
            // a second task, because the store's request may not stop when cancelled
            let limit = Task { @MainActor in
                do {
                    try await Task.sleep(nanoseconds: Tips.timeout)
                    reply.send([])
                } catch { /* the store answered first */ }
            }
            let products = (try? await Product.products(for: Tips.ids)) ?? []
            limit.cancel()
            reply.send(Tips.list(products))
        }
    }

    @objc func tip(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), Tips.ids.contains(id) else {
            return call.resolve(["result": "failed"])
        }
        Task { @MainActor in
            call.resolve(["result": await self.buyTip(id)])
        }
    }

    /// "done", "pending", "cancelled" or "failed".
    @MainActor
    private func buyTip(_ id: String) async -> String {
        do {
            guard let product = try await Product.products(for: [id]).first else { return "failed" }
            let outcome: Product.PurchaseResult
            if #available(iOS 17.0, *), let scene = bridge?.viewController?.view.window?.windowScene {
                outcome = try await product.purchase(confirmIn: scene)
            } else {
                outcome = try await product.purchase()
            }
            switch outcome {
            case .success(let verification):
                // an unverified transaction is left unfinished
                guard case .verified(let transaction) = verification else { return "failed" }
                await transaction.finish()
                return "done"
            case .pending:
                return "pending"
            case .userCancelled:
                return "cancelled"
            @unknown default:
                return "failed"
            }
        } catch StoreKitError.userCancelled {
            return "cancelled"
        } catch {
            return "failed"
        }
    }

    /// Transactions that arrive outside `purchase()`: approvals, and any left unfinished last time.
    func listenForTips() -> Task<Void, Never> {
        Task.detached { [weak self] in
            for await update in StoreKit.Transaction.updates {
                guard case .verified(let transaction) = update else { continue }
                await transaction.finish()
                // a refund comes this way too, and is no reason to say thank you
                guard transaction.revocationDate == nil, Tips.ids.contains(transaction.productID) else { continue }
                await MainActor.run { [weak self] in
                    self?.notifyListeners("tipDone", data: ["id": transaction.productID])
                }
            }
        }
    }
}
