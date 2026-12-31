import XCTest

/// Every plugin method that can run on a simulator, through the stub page.
final class PluginTests: NNCTestCase {
    static let stubArgs = ["-nncStub", "-nncLocalJson", "-nncPort", "8765"]

    private func open() {
        launch(Self.stubArgs)
        XCTAssertTrue(app.webViews.buttons["info"].waitForExistence(timeout: 90), "the stub page did not load")
    }

    private func tap(_ step: String) {
        let button = app.webViews.buttons[step]
        XCTAssertTrue(button.waitForExistence(timeout: 20), "no button \(step)")
        button.tap()
    }

    @discardableResult
    private func result(_ step: String, timeout: TimeInterval = 60) -> String {
        let text = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "RESULT \(step) ")).firstMatch
        let found = text.waitForExistence(timeout: timeout)
        if !found {
            shot("no-result-\(step)")
            note("tree-\(step)", app.debugDescription)
        }
        XCTAssertTrue(found, "no result for \(step)")
        let label = text.label
        note("result-\(step)", label)
        XCTAssertTrue(label.hasPrefix("RESULT \(step) PASS"), label)
        return label
    }

    private func run(_ step: String, timeout: TimeInterval = 60) {
        tap(step)
        result(step, timeout: timeout)
    }

    func test01_LaunchAndInfo() {
        open()
        shot("launch")
        run("info")
        run("haptic")
    }

    func test02_SavedState() {
        open()
        run("storage")
        run("recover")
        run("saveMarker")
        app.terminate()
        open()
        run("loadMarker")
    }

    func test03_ReadingFixtures() {
        open()
        run("reading", timeout: 300)
    }

    func test04_Barcodes() {
        open()
        run("barcodes", timeout: 120)
    }

    func test05_Classify() {
        open()
        run("classify", timeout: 120)
        run("missingFile")
    }

    func test06_CameraOnSimulator() {
        open()
        run("camera")
    }

    func test07_OnlyOpenFoodFacts() {
        open()
        run("netRefuses")
        run("netLocal", timeout: 90)
    }

    func test08_FocusOpensKeyboard() {
        open()
        run("focus")
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10), "focus() did not open the keyboard")
        shot("keyboard")
    }

    func test09_Share() {
        open()
        tap("share")
        let sheet = first([app.otherElements["ActivityListView"], app.navigationBars["UIActivityContentView"], app.buttons["Close"]], timeout: 30)
        sleep(2)
        shot("share-sheet")
        XCTAssertNotNil(sheet, "the share sheet did not open")
        if let close = first([app.buttons["header.closeButton"], app.buttons["Close"]], timeout: 5) {
            close.tap()
        } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
        }
        result("share", timeout: 30)
    }

    // MARK: - Apple Health

    private func allowHealth(_ name: String) {
        let health = XCUIApplication(bundleIdentifier: "com.apple.HealthPrivacyService")
        let turnOn = first([
            app.staticTexts["Turn On All"], app.buttons["Turn On All"],
            health.staticTexts["Turn On All"], health.buttons["Turn On All"]
        ], timeout: 40)
        shot("health-sheet-\(name)")
        if turnOn == nil { note("tree-health-\(name)", app.debugDescription) }
        XCTAssertNotNil(turnOn, "the Health permission sheet did not show")
        turnOn?.tap()
        let allow = first([app.buttons["Allow"], health.buttons["Allow"]], timeout: 15)
        XCTAssertNotNil(allow, "no Allow button")
        allow?.tap()
    }

    func test10_HealthAsk() {
        open()
        tap("healthAsk")
        allowHealth("read")
        result("healthAsk", timeout: 30)
        run("healthEmpty")
    }

    func test11_HealthReadsASample() {
        open()
        tap("healthSeed")
        allowHealth("write")
        result("healthSeed", timeout: 60)
    }

    // MARK: - the system photo picker

    /// A picture in the picker's grid. The picker runs in its own process but shows up in the app's tree.
    private func pictures(_ containing: String) -> XCUIElement {
        app.images.matching(NSPredicate(format: "(label BEGINSWITH 'Photo' OR label BEGINSWITH 'Screenshot') AND label CONTAINS %@", containing)).firstMatch
    }

    private func pick(_ containing: String, _ name: String) -> String {
        open()
        tap("pick")
        let picture = pictures(containing)
        let found = picture.waitForExistence(timeout: 40)
        sleep(2)
        shot("picker-\(name)")
        note("tree-picker-\(name)", app.debugDescription)
        XCTAssertTrue(found, "no picture matching \(containing) in the picker")
        picture.tap()
        return result("pick", timeout: 90)
    }

    func test12_PickABigSidewaysPhoto() {
        let label = pick("March 15", "big")
        XCTAssertTrue(label.contains("2250x3000 jpg"), "expected upright 2250x3000: \(label)")
    }

    func test13_PickAScreenshotFile() {
        let label = pick("May 20", "png")
        XCTAssertTrue(label.contains("1170x2532 png"), label)
    }

    func test14_ScreenshotFilterAndCancel() {
        open()
        tap("pickShots")
        sleep(6)
        shot("picker-screenshots-only")
        note("tree-picker-screenshots", app.debugDescription)
        let cancel = first([app.navigationBars.buttons["Cancel"], app.buttons["Cancel"], app.buttons["Close"]], timeout: 20)
        if let cancel = cancel {
            cancel.tap()
        } else {
            app.swipeDown(velocity: .fast)
        }
        result("pickShots", timeout: 30)
    }
}
