import XCTest
import StoreKit
import StoreKitTest

/// The tips, through the stub page, against Tips.storekit. No money and no App Store.
final class TipsTests: NNCTestCase {
    private var store: SKTestSession!

    override func setUpWithError() throws {
        store = try SKTestSession(configurationFileNamed: "Tips")
        store.resetToDefaultState()
        store.clearTransactions()
        store.disableDialogs = true
        store.storefront = "USA"
        store.locale = Locale(identifier: "en_US")
    }

    override func tearDownWithError() throws {
        store?.clearTransactions()
        store?.resetToDefaultState()
    }

    private func open() {
        launch(PluginTests.stubArgs)
        XCTAssertTrue(app.webViews.buttons["tipList"].waitForExistence(timeout: 90), "the stub page did not load")
    }

    private func tap(_ step: String) {
        let button = app.webViews.buttons[step]
        XCTAssertTrue(button.waitForExistence(timeout: 20), "no button \(step)")
        button.tap()
    }

    @discardableResult
    private func result(_ step: String) -> String {
        let text = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "RESULT \(step) ")).firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 60), "no result for \(step)")
        let label = text.label
        note("result-\(step)", label)
        XCTAssertTrue(label.hasPrefix("RESULT \(step) PASS"), label)
        return label
    }

    func test01_List() {
        open()
        tap("tipList")
        let label = result("tipList")
        XCTAssertTrue(label.contains("$0.99 $2.99 $4.99"), label)
    }

    func test02_Buy() {
        open()
        tap("tipBuy")
        result("tipBuy")
        XCTAssertEqual(store.allTransactions().count, 1)
        // a consumable can be bought again
        tap("tipBuyAgain")
        result("tipBuyAgain")
        XCTAssertEqual(store.allTransactions().count, 2)
    }

    func test03_AskToBuyThenApproved() throws {
        store.askToBuyEnabled = true
        open()
        tap("tipAsk")
        result("tipAsk")
        let waiting = try XCTUnwrap(store.allTransactions().first { $0.pendingAskToBuyConfirmation })
        try store.approveAskToBuyTransaction(identifier: waiting.identifier)
        result("tipApproved")
    }

    @MainActor
    func test04_Failure() async throws {
        guard #available(iOS 17.0, *) else { throw XCTSkip("simulated errors need iOS 17") }
        try await store.setSimulatedError(.purchase(.productUnavailable), forAPI: .purchase)
        open()
        tap("tipFail")
        result("tipFail")
    }

    func test05_UnknownProduct() {
        open()
        tap("tipUnknown")
        result("tipUnknown")
        XCTAssertEqual(store.allTransactions().count, 0)
    }
}
