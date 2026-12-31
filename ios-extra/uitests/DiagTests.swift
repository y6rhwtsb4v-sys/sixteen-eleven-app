import XCTest

/// What the phone's classifier says about the food photograph.
final class DiagTests: NNCTestCase {
    func testClassifyFood() {
        launch(PluginTests.stubArgs)
        let b = app.webViews.buttons["classifyFood"]
        XCTAssertTrue(b.waitForExistence(timeout: 90))
        b.tap()
        let text = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'RESULT classifyFood '")).firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 90))
        note("result-food", text.label)
    }
}
