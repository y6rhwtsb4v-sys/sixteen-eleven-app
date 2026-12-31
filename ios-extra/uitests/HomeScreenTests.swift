import XCTest

/// A picture of the icon on the Home Screen, to see whether the name is cut off.
final class HomeScreenTests: NNCTestCase {
    func testNameUnderTheIcon() {
        launch()
        sleep(3)
        shot("app-as-launched")
        XCUIDevice.shared.press(.home)
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let icon = board.icons.matching(NSPredicate(format: "label BEGINSWITH 'No Nonsense'")).firstMatch
        _ = icon.waitForExistence(timeout: 15)
        var pages = 0
        while !icon.isHittable && pages < 4 {
            board.swipeLeft()
            pages += 1
            sleep(1)
        }
        sleep(1)
        shot("home-screen")
        XCTAssertTrue(icon.exists, "no icon on the Home Screen")
    }
}
