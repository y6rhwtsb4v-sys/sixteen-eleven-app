import XCTest

/// Opens every sheet once while the workflow films the screen.
final class MotionTests: NNCTestCase {
    private func button(_ format: String, _ text: String) -> XCUIElement {
        app.webViews.buttons.matching(NSPredicate(format: format, text)).firstMatch
    }

    private func tap(_ b: XCUIElement) {
        XCTAssertTrue(b.waitForExistence(timeout: 30), "not on screen: \(b)")
        b.tap()
    }

    func testSheets() {
        launch(PluginTests.stubArgs)
        tap(app.webViews.buttons["storeEvening"])
        sleep(3)
        app.terminate()
        launch()
        XCTAssertTrue(app.webViews.buttons["Settings"].waitForExistence(timeout: 90))
        sleep(4)
        for round in 1...2 {
            tap(app.webViews.buttons["Food"].firstMatch)
            sleep(3)
            shot("motion-Food-\(round)")
            tap(app.webViews.buttons["Cancel"].firstMatch)
            sleep(3)
        }
    }
}
