import XCTest

/// The real screens, tapped through the way a person would.
final class JourneyTests: NNCTestCase {
    private var web: XCUIElementQuery { app.webViews }

    /// `fresh` empties the saved log first.
    private func open(fresh: Bool = false, _ extra: [String] = []) {
        launch((fresh ? ["-nncReset"] : []) + extra)
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 60), "no web view")
    }

    private func expect(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 25) {
        let found = element.waitForExistence(timeout: timeout)
        if !found {
            shot("missing")
            note("tree-missing", app.debugDescription)
        }
        XCTAssertTrue(found, "not on screen: \(what)")
    }

    private func button(_ format: String, _ text: String) -> XCUIElement {
        app.webViews.buttons.matching(NSPredicate(format: format, text)).firstMatch
    }

    private func tap(_ label: String) {
        let b = button("label == %@", label)
        expect(b, "button “\(label)”")
        b.tap()
    }

    private func tapStarting(_ label: String) {
        let b = button("label BEGINSWITH %@", label)
        expect(b, "button starting “\(label)”")
        b.tap()
    }

    private func tapContaining(_ label: String) {
        let b = button("label CONTAINS %@", label)
        expect(b, "button with “\(label)”")
        b.tap()
    }

    private func says(_ text: String) {
        expect(app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch, "text “\(text)”")
    }

    private func typeFood(_ text: String) {
        tap("Food")
        let field = app.webViews.textFields.firstMatch
        expect(field, "the food field")
        if !app.keyboards.firstMatch.waitForExistence(timeout: 10) {
            shot("no-keyboard-\(text)")
            note("tree-no-keyboard-\(text)", app.debugDescription)
            XCTFail("the keyboard did not open with Add food")
        }
        field.typeText(text)
    }

    /// First run is done by whichever journey needs a goal.
    private func setGoal() {
        says("How many calories a day?")
        for digit in ["1", "8", "0", "0"] { tap(digit) }
        tap("Use 1,800 a day")
        let notNow = app.webViews.buttons.matching(NSPredicate(format: "label == 'Not now' OR label ENDSWITH 'type it myself'")).firstMatch
        expect(notNow, "the Apple Health step")
        notNow.tap()
        says("1,800 calories left today")
    }

    func test01_FirstRunAndGoalKept() {
        open(fresh: true)
        says("How many calories a day?")
        shot("first-run")
        setGoal()
        shot("day-empty")
        app.terminate()
        open()
        says("1,800 calories left today")
    }

    func test02_TypedNumberNamedNumberAndUndo() {
        open(fresh: true)
        setGoal()
        typeFood("320")
        shot("typing-a-number")
        tapContaining("Add 320 calories")
        says("1,480 calories left today")
        tap("Undo")
        says("1,800 calories left today")
        typeFood("320 burrito")
        tapContaining("as 320 calories")
        says("1,480 calories left today")
        shot("day-burrito")
    }

    func test03_FoodFromTheListEditDeleteUndo() {
        open(fresh: true)
        setGoal()
        typeFood("banana")
        let hit = button("label BEGINSWITH[c] %@", "Banana")
        expect(hit, "a banana in the results", timeout: 40)
        shot("results")
        hit.tap()
        let add = button("label CONTAINS %@ AND label CONTAINS ' to '", "Add ")
        expect(add, "the Add key")
        shot("portion")
        add.tap()
        expect(button("label CONTAINS %@", "Change or delete"), "the food on the day")
        tapContaining("Change or delete")
        let more = button("label == %@", "More")
        expect(more, "the + of the amount")
        more.tap()
        shot("edit")
        tap("Save")
        tapContaining("Change or delete")
        tapStarting("Delete ")
        says("Nothing eaten yet")
        tap("Undo")
        expect(button("label CONTAINS %@", "Change or delete"), "the food again")
    }

    func test04_ScreenshotToSubtract() {
        open(fresh: true)
        setGoal()
        tap("Burned")
        shot("burned")
        tapContaining("Pick a screenshot")
        let picture = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo' OR label BEGINSWITH 'Screenshot'")).firstMatch
        expect(picture, "a screenshot in the picker (the screenshots filter is on)", timeout: 40)
        sleep(2)
        shot("picker")
        // the picker says its pictures cannot be hit, so tap the place
        picture.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        let subtract = button("label CONTAINS %@", "Subtract 639")
        let right = button("label CONTAINS %@", "right")
        _ = first([subtract, right], timeout: 90)
        shot("is-this-right")
        note("tree-reading", app.debugDescription)
        // the picture says neither "whole day" nor "workout", so the app asks
        let wholeDay = button("label == %@", "My whole day")
        if wholeDay.waitForExistence(timeout: 10) { wholeDay.tap() }
        if right.exists { right.tap() }
        expect(subtract, "the Subtract key", timeout: 90)
        subtract.tap()
        says("calories left today")
        expect(app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'From a screenshot'")).firstMatch, "the burned line")
        shot("day-burned")
    }

    func test05_ProgressAndSettings() {
        open(fresh: true)
        setGoal()
        typeFood("450")
        tapContaining("Add 450 calories")
        tap("Progress")
        says("Last 7 days")
        sleep(1)
        shot("progress")
        tap("Done")
        tap("Settings")
        says("Settings")
        sleep(1)
        shot("settings")
        tapContaining("Daily goal")
        sleep(1)
        shot("settings-goal")
    }

    func test06_DarkMode() {
        // the workflow switches the simulator to dark before this one runs
        open(fresh: true)
        shot("dark-first-run")
        setGoal()
        typeFood("320 burrito")
        shot("dark-typing")
        tapContaining("as 320 calories")
        says("1,480 calories left today")
        sleep(1)
        shot("dark-day")
    }

    func test07_LargeText() {
        open(fresh: true, ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryXXXL"])
        shot("large-first-run")
        setGoal()
        typeFood("banana")
        expect(button("label BEGINSWITH[c] %@", "Banana"), "a banana in the results", timeout: 40)
        shot("large-results")
        button("label BEGINSWITH[c] %@", "Banana").tap()
        sleep(1)
        shot("large-portion")
        let add = button("label CONTAINS %@ AND label CONTAINS ' to '", "Add ")
        expect(add, "the Add key")
        XCTAssertTrue(add.isHittable, "the Add key is off screen at large text")
        add.tap()
        sleep(1)
        shot("large-day")
        XCTAssertTrue(button("label == %@", "Food").isHittable, "the Food key is off screen at large text")
    }
}
