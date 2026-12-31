import XCTest
import StoreKit
import StoreKitTest

/// The pictures for the App Store: the real app with an example day put in through the stub page.
/// Run on the biggest iPhone only, with the status bar set to 9:41.
class StorePictures: NNCTestCase {
    var folder: String { "store" }
    var appearance: XCUIDevice.Appearance { .light }

    override func setUp() {
        continueAfterFailure = false
        XCUIDevice.shared.appearance = appearance
    }

    override func tearDown() {
        XCUIDevice.shared.appearance = .light
    }

    private func picture(_ name: String) {
        sleep(2)
        shot("\(folder)-\(name)")
    }

    /// Writes an example log, then starts the app on it.
    private func day(_ which: String) {
        launch(PluginTests.stubArgs)
        let seed = app.webViews.buttons[which]
        XCTAssertTrue(seed.waitForExistence(timeout: 90), "no \(which) on the stub page")
        seed.tap()
        let done = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "RESULT \(which) PASS")).firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 30), "\(which) was not saved")
        app.terminate()
        launch()
        XCTAssertTrue(app.webViews.buttons["Settings"].waitForExistence(timeout: 90), "the app did not start")
    }

    private func button(_ format: String, _ text: String) -> XCUIElement {
        app.webViews.buttons.matching(NSPredicate(format: format, text)).firstMatch
    }

    private func tap(_ b: XCUIElement) {
        XCTAssertTrue(b.waitForExistence(timeout: 30), "not on screen: \(b)")
        b.tap()
    }

    private func typed(_ text: String) {
        tap(app.webViews.buttons["Food"].firstMatch)
        let field = app.webViews.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 30))
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 10)
        field.typeText(text)
    }

    /// The picture that many places from the newest in the system picker.
    private func choose(_ fromNewest: Int) {
        let photos = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo' OR label BEGINSWITH 'Screenshot'"))
        XCTAssertTrue(photos.firstMatch.waitForExistence(timeout: 40), "no pictures in the picker")
        sleep(3)
        // the picker says its pictures cannot be hit, so go by where they are
        let screen = app.frame
        let newestFirst = photos.allElementsBoundByIndex.filter { screen.contains(CGPoint(x: $0.frame.midX, y: $0.frame.midY)) }.sorted {
            (Int($0.frame.minY), Int($0.frame.minX)) < (Int($1.frame.minY), Int($1.frame.minX))
        }
        XCTAssertTrue(newestFirst.count > fromNewest)
        newestFirst[fromNewest].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    }

    func test01_DayMorning() {
        day("storeMorning")
        picture("01-day-morning")
    }

    func test02_DayEvening() {
        day("storeEvening")
        picture("02-day-evening")
    }

    func test03_DayWatch() {
        day("storeWatch")
        let breakfast = button("label BEGINSWITH %@", "Breakfast, ")
        let lunch = button("label BEGINSWITH %@", "Lunch, ")
        XCTAssertTrue(lunch.waitForExistence(timeout: 30))
        // drag the list until Lunch sits where Breakfast was
        let top = breakfast.frame.minY
        for _ in 0..<4 {
            let by = lunch.frame.minY - top
            if abs(by) < 4 { break }
            let origin = app.coordinate(withNormalizedOffset: .zero)
            let from = origin.withOffset(CGVector(dx: 8, dy: top + 330))
            let to = origin.withOffset(CGVector(dx: 8, dy: top + 330 - by - (by > 0 ? 10 : -10)))
            from.press(forDuration: 0.05, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.5)
            sleep(1)
        }
        note("result-store-scroll", "lunch \(lunch.frame.minY), wanted \(top)")
        picture("03-day-watch")
    }

    func test04_AddNumber() {
        day("storeEvening")
        typed("320 burrito")
        XCTAssertTrue(button("label CONTAINS %@", "as 320 calories").waitForExistence(timeout: 30))
        picture("04-add-number")
    }

    func test05_Meal() {
        day("storeMorning")
        typed("2 eggs, toast with butter and a coffee")
        tap(button("label BEGINSWITH %@", "Look up "))
        XCTAssertTrue(button("label CONTAINS %@", "foods, ").waitForExistence(timeout: 60))
        picture("05-meal")
    }

    func test06_Label() {
        day("storeEvening")
        tap(app.webViews.buttons["Food"].firstMatch)
        tap(button("label CONTAINS %@", "Scan a label or barcode"))
        tap(button("label CONTAINS %@", "Choose a photo"))
        choose(1) // the label arrived just before the screenshot
        sleep(12)
        picture("06-label")
    }

    func test07_Reading() {
        day("storeEvening")
        tap(app.webViews.buttons["Burned"].firstMatch)
        tap(button("label CONTAINS %@", "Pick a screenshot"))
        choose(0)
        XCTAssertTrue(first([button("label CONTAINS %@", "Subtract "), button("label CONTAINS %@", "right")], timeout: 90) != nil)
        picture("07-reading")
    }

    func test08_Week() {
        day("storeWeek")
        tap(app.webViews.buttons["Progress"])
        XCTAssertTrue(app.webViews.staticTexts["Last 7 days"].waitForExistence(timeout: 30))
        picture("08-week")
    }

    func test09_Burned() {
        day("storeEvening")
        tap(app.webViews.buttons["Burned"].firstMatch)
        XCTAssertTrue(button("label CONTAINS %@", "Pick a screenshot").waitForExistence(timeout: 30))
        picture("09-burned")
    }

    func test11_TipSheet() throws {
        let store = try SKTestSession(configurationFileNamed: "Tips")
        store.resetToDefaultState()
        store.disableDialogs = true
        store.storefront = "USA"
        store.locale = Locale(identifier: "en_US")
        day("storeEvening")
        tap(app.webViews.buttons["Settings"])
        tap(button("label CONTAINS %@", "Tip sum"))
        let priced = button("label CONTAINS %@", "4.99")
        XCTAssertTrue(priced.waitForExistence(timeout: 40), "no prices from the test store")
        picture("tip-sheet")
    }

    /// Only when there is a photograph of food to choose.
    func test12_FoodPhoto() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["NNC_FOOD"] == "1", "no food photograph to use")
        day("storeEvening")
        tap(app.webViews.buttons["Food"].firstMatch)
        tap(button("label CONTAINS %@", "Photo of your food"))
        tap(button("label CONTAINS %@", "Choose from your photos"))
        choose(2) // it arrived before the label and the screenshot
        XCTAssertTrue(app.webViews.staticTexts["What is it?"].waitForExistence(timeout: 30))
        sleep(12)
        picture("food-photo")
    }

    func test10_FirstRunHealth() {
        launch(["-nncReset"])
        for digit in ["2", "0", "0", "0"] { tap(app.webViews.buttons[digit].firstMatch) }
        tap(app.webViews.buttons["Use 2,000 a day"])
        XCTAssertTrue(app.webViews.buttons.matching(NSPredicate(format: "label == 'Not now' OR label ENDSWITH 'type it myself'")).firstMatch.waitForExistence(timeout: 30))
        picture("10-first-run-health")
    }
}

/// The same set in dark mode.
final class StoreDarkPictures: StorePictures {
    override var folder: String { "storedark" }
    override var appearance: XCUIDevice.Appearance { .dark }
}
