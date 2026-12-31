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
        for (open, close) in [("Food", "Cancel"), ("Burned", "Cancel"), ("Progress", "Done"), ("Settings", "Done")] {
            tap(app.webViews.buttons[open].firstMatch)
            sleep(2)
            shot("motion-\(open)")
            tap(app.webViews.buttons[close].firstMatch)
            sleep(2)
        }
        tap(app.webViews.buttons["Burned"].firstMatch)
        sleep(2)
        tap(button("label CONTAINS %@", "Pick a screenshot"))
        sleep(5)
        shot("motion-picker")
        if let close = first([app.navigationBars.buttons["Cancel"], app.buttons["Cancel"], app.buttons["Close"]], timeout: 20) {
            close.tap()
        } else {
            app.swipeDown(velocity: .fast)
        }
        sleep(3)
        shot("motion-back")
        tap(app.webViews.buttons["Cancel"].firstMatch)
        sleep(2)

        // Photo of your food
        tap(app.webViews.buttons["Food"].firstMatch)
        sleep(2)
        tap(button("label CONTAINS %@", "Photo of your food"))
        sleep(2)
        tap(button("label CONTAINS %@", "Choose from your photos"))
        let photos = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo'"))
        XCTAssertTrue(photos.firstMatch.waitForExistence(timeout: 40))
        sleep(3)
        let screen = app.frame
        let newest = photos.allElementsBoundByIndex.filter { screen.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY)) }
            .min { (Int($0.frame.minY), Int($0.frame.minX)) < (Int($1.frame.minY), Int($1.frame.minX)) }
        XCTAssertNotNil(newest)
        newest?.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(app.webViews.staticTexts["What is it?"].waitForExistence(timeout: 30))
        sleep(10)
        shot("motion-food-photo")
    }
}
