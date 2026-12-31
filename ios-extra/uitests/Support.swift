import XCTest

/// Shared by the tests: launching, pictures of the screen, and the system sheets.
class NNCTestCase: XCTestCase {
    var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
    }

    func launch(_ extra: [String] = []) {
        app = XCUIApplication()
        app.launchArguments = extra
        app.launch()
    }

    func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = "screen-" + name
        a.lifetime = .keepAlways
        add(a)
    }

    func note(_ name: String, _ text: String) {
        let a = XCTAttachment(string: text)
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    /// The Health permission sheet: switch everything on and allow, or refuse.
    func answerHealthSheet(of host: XCUIApplication, allow: Bool, _ name: String, required: Bool = true) {
        let service = XCUIApplication(bundleIdentifier: "com.apple.HealthPrivacyService")
        let turnOn = first([
            host.staticTexts["Turn On All"], host.buttons["Turn On All"],
            service.staticTexts["Turn On All"], service.buttons["Turn On All"]
        ], timeout: required ? 40 : 8)
        if turnOn == nil {
            if required {
                shot("health-sheet-missing-\(name)")
                note("tree-health-\(name)", host.debugDescription)
                XCTFail("the Health permission sheet did not show")
            }
            return
        }
        shot("health-sheet-\(name)")
        if allow {
            turnOn?.tap()
            let button = first([host.buttons["Allow"], service.buttons["Allow"]], timeout: 15)
            XCTAssertNotNil(button, "no Allow button")
            button?.tap()
        } else {
            let button = first([host.buttons["Don’t Allow"], host.buttons["Don't Allow"],
                                service.buttons["Don’t Allow"], service.buttons["Don't Allow"]], timeout: 15)
            if button == nil { note("tree-health-\(name)", host.debugDescription) }
            XCTAssertNotNil(button, "no Don't Allow button")
            button?.tap()
            // iOS then says the switches can be turned on later in the Health app
            first([host.alerts.buttons["OK"], service.alerts.buttons["OK"],
                   host.buttons["OK"], service.buttons["OK"]], timeout: 10)?.tap()
        }
    }

    /// The first of these that shows up within the time.
    func first(_ elements: [XCUIElement], timeout: TimeInterval) -> XCUIElement? {
        let end = Date().addingTimeInterval(timeout)
        repeat {
            if let e = elements.first(where: { $0.exists }) { return e }
            usleep(300_000)
        } while Date() < end
        return nil
    }
}
