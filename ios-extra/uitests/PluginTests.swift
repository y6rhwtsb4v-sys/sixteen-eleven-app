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

    // MARK: - the system photo picker

    /// The picker runs in its own process but shows up in the app's tree. Our pictures are told apart
    /// by the dates inside them; Apple's own samples are older.
    private func pick(_ date: String, _ name: String) -> String {
        open()
        tap("pick")
        let photos = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo' OR label BEGINSWITH 'Screenshot'"))
        XCTAssertTrue(photos.firstMatch.waitForExistence(timeout: 40), "no pictures in the picker")
        sleep(2)
        let picture = photos.matching(NSPredicate(format: "label CONTAINS %@", date)).firstMatch
        for _ in 0..<6 where !(picture.exists && picture.isHittable) { app.swipeUp() }
        sleep(2)
        shot("picker-\(name)")
        note("tree-picker-\(name)", app.debugDescription)
        XCTAssertTrue(picture.exists, "no picture of \(date) in the picker")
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

    func test15_WebViewFollowsDarkMode() {
        XCUIDevice.shared.appearance = .dark
        defer { XCUIDevice.shared.appearance = .light }
        sleep(2)
        open()
        tap("appearance")
        let label = result("appearance", timeout: 30)
        XCTAssertTrue(label.contains("PASS dark"), label)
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
