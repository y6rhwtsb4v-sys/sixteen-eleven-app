import XCTest

/// Apple Health on a simulator that starts with no data. The tests run in order and build on each other.
final class HealthTests: NNCTestCase {
    private var reads = 0

    struct Snapshot {
        var active: Double?, resting: Double?, yesterdayActive: Double?
        var workouts: [(String, Double)] = []
        var kg: [Double] = []
    }

    private func openStub() {
        launch(PluginTests.stubArgs)
        XCTAssertTrue(app.webViews.buttons["info"].waitForExistence(timeout: 90), "the stub page did not load")
        reads = 0
    }

    private func line(_ prefix: String, timeout: TimeInterval = 60) -> String {
        let text = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: timeout), "no result starting \(prefix)")
        note("result-health", text.label)
        return text.label
    }

    private func snapshot() -> Snapshot {
        reads += 1
        app.webViews.buttons["healthSnapshot"].tap()
        let prefix = "RESULT healthSnapshot PASS n=\(reads) "
        let label = line(prefix)
        let json = try? JSONSerialization.jsonObject(with: Data(label.dropFirst(prefix.count).utf8)) as? [String: Any]
        XCTAssertNotNil(json, "unreadable result: \(label)")
        var s = Snapshot()
        s.active = (json?["a"] as? NSNumber)?.doubleValue
        s.resting = (json?["r"] as? NSNumber)?.doubleValue
        s.yesterdayActive = (json?["ya"] as? NSNumber)?.doubleValue
        s.workouts = (json?["wo"] as? [[Any]] ?? []).map { ($0[0] as? String ?? "", ($0[1] as? NSNumber)?.doubleValue ?? -1) }
        s.kg = (json?["kg"] as? [NSNumber] ?? []).map { $0.doubleValue }
        return s
    }

    /// Runs one of the two seeding apps, then comes back to ours.
    private func seed(_ who: String, _ items: String, retry: Bool = true) {
        let seeder = XCUIApplication(bundleIdentifier: "com.tyrellpowe.nononsensecal.\(who)")
        seeder.launchArguments = ["-seed", items]
        seeder.launch()
        answerHealthSheet(of: seeder, allow: true, who, required: false)
        let done = seeder.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'seeded' OR label BEGINSWITH 'error'")).firstMatch
        let finished = done.waitForExistence(timeout: 60)
        if retry && (!finished || done.label.contains("timed out")) {
            note("result-seed-retry", "\(who) asked again")
            seeder.terminate()
            seed(who, items, retry: false)
            return
        }
        XCTAssertTrue(finished, "\(who) did not finish")
        XCTAssertEqual(done.label, "seeded", "\(who): \(done.label)")
        seeder.terminate()
        app.activate()
    }

    func test1_AllowAndNoData() {
        openStub()
        app.webViews.buttons["healthAsk"].tap()
        answerHealthSheet(of: app, allow: true, "allow")
        XCTAssertTrue(line("RESULT healthAsk ").hasPrefix("RESULT healthAsk PASS"))
        app.webViews.buttons["healthEmpty"].tap()
        XCTAssertTrue(line("RESULT healthEmpty ").hasPrefix("RESULT healthEmpty PASS"))
        let s = snapshot()
        XCTAssertNil(s.active, "no data must be null, not 0")
        XCTAssertNil(s.resting)
        XCTAssertTrue(s.workouts.isEmpty && s.kg.isEmpty)
    }

    func test2_WatchAndPhoneAreNotAddedUp() {
        openStub()
        // the same ten minutes counted by both (watch 100, phone 80), plus 50 only the phone saw
        seed("seedwatch", "active:100:10:20,resting:1000:10:20,mass:70.5:5:5")
        seed("seedphone", "active:80:10:20,active:50:30:40")
        let s = snapshot()
        note("result-overlap", "active=\(s.active ?? -1) (both sources added would be 230)")
        XCTAssertNotNil(s.active)
        let active = (s.active ?? 0).rounded()
        XCTAssertTrue(active == 150 || active == 130, "expected 150 or 130 (one of the two for the shared time), got \(active)")
        XCTAssertEqual((s.resting ?? 0).rounded(), 1000)
        XCTAssertEqual(s.kg, [70.5])
    }

    func test3_OverMidnight() {
        openStub()
        let before = snapshot()
        seed("seedphone", "active:60:-10:10") // the source Health puts first
        let after = snapshot()
        note("result-midnight", "yesterday \(before.yesterdayActive ?? 0) -> \(after.yesterdayActive ?? 0), today \(before.active ?? 0) -> \(after.active ?? 0)")
        XCTAssertEqual(((after.yesterdayActive ?? 0) - (before.yesterdayActive ?? 0)).rounded(), 30, "half belongs to yesterday")
        XCTAssertEqual(((after.active ?? 0) - (before.active ?? 0)).rounded(), 30, "half belongs to today")
    }

    func test4_WorkoutInsideTheDayTotal() {
        openStub()
        let before = snapshot()
        seed("seedwatch", "workout:200:50:60")
        let after = snapshot()
        XCTAssertEqual(((after.active ?? 0) - (before.active ?? 0)).rounded(), 200, "the workout's calories are part of the day total, once")
        XCTAssertEqual(after.workouts.count, 1)
        XCTAssertEqual(after.workouts.first?.0, "Run")
        XCTAssertEqual((after.workouts.first?.1 ?? 0).rounded(), 200)
    }

    func test5_Weights() {
        openStub()
        seed("seedphone", "mass:71.2:45:45")
        XCTAssertEqual(snapshot().kg, [70.5, 71.2], "both weights, oldest first")
    }

    func test6_RisingTotalAfterComingBack() {
        openStub()
        let before = snapshot()
        XCUIDevice.shared.press(.home)
        seed("seedwatch", "active:40:62:64") // also brings our app back
        let after = snapshot()
        XCTAssertEqual(((after.active ?? 0) - (before.active ?? 0)).rounded(), 40)
    }

    /// The real screen: connect, leave, burn more, come back. The figure must have risen by itself.
    func test7_ScreenRefreshesWhenTheAppComesBack() {
        launch(["-nncReset"])
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 60))
        let skip = app.webViews.buttons["Skip"]
        XCTAssertTrue(skip.waitForExistence(timeout: 30), "no first run")
        skip.tap()
        let notNow = app.webViews.buttons.matching(NSPredicate(format: "label == 'Not now' OR label ENDSWITH 'type it myself'")).firstMatch
        XCTAssertTrue(notNow.waitForExistence(timeout: 30), "no Apple Health step")
        notNow.tap()
        app.webViews.buttons["Burned"].firstMatch.tap()
        let use = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Apple Watch and Health' OR label CONTAINS 'Use Apple Health'")).firstMatch
        XCTAssertTrue(use.waitForExistence(timeout: 20), "no Use Apple Health row")
        use.tap()
        answerHealthSheet(of: app, allow: true, "screen", required: false)
        // the sheet stays open and the row shows what was read
        let read = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Active today, read at'")).firstMatch
        let answered = read.waitForExistence(timeout: 30)
        shot("health-row")
        note("tree-health-row", app.debugDescription)
        XCTAssertTrue(answered, "the Apple Health row shows no figure")
        note("result-health-row", read.label)
        app.webViews.buttons["Cancel"].firstMatch.tap()
        let figure = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Add burned calories'")).firstMatch
        let shown = figure.waitForExistence(timeout: 30)
        if !shown { shot("health-no-figure"); note("tree-health-no-figure", app.debugDescription) }
        XCTAssertTrue(shown, "no burned figure on the day")
        sleep(3)
        let first = number(figure.label)
        shot("health-day-before")
        XCTAssertGreaterThan(first, 0, "nothing from Health on the screen: \(figure.label)")
        XCUIDevice.shared.press(.home)
        seed("seedwatch", "active:40:66:68")
        let risen = expectation(for: NSPredicate { _, _ in self.number(figure.label) == first + 40 }, evaluatedWith: NSNull())
        let outcome = XCTWaiter().wait(for: [risen], timeout: 30)
        shot("health-day-after")
        note("result-refresh", "\(first) -> \(figure.label)")
        XCTAssertEqual(outcome, .completed, "the figure did not rise by 40: \(first) -> \(figure.label)")
    }

    private func number(_ label: String) -> Int {
        Int(label.prefix { $0.isNumber || $0 == "," }.filter { $0.isNumber }) ?? 0
    }
}

/// Run on its own on a fresh install: what the app sees after "Don't Allow".
final class HealthDenyTests: NNCTestCase {
    func testDontAllow() {
        launch(PluginTests.stubArgs)
        XCTAssertTrue(app.webViews.buttons["info"].waitForExistence(timeout: 90))
        app.webViews.buttons["healthAsk"].tap()
        answerHealthSheet(of: app, allow: false, "deny")
        let asked = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'RESULT healthAsk '")).firstMatch
        XCTAssertTrue(asked.waitForExistence(timeout: 30), "healthRequest never answered")
        note("result-deny-ask", asked.label)
        XCTAssertTrue(asked.label.hasPrefix("RESULT healthAsk PASS"), asked.label)
        app.webViews.buttons["healthSnapshot"].tap()
        let snap = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'RESULT healthSnapshot '")).firstMatch
        XCTAssertTrue(snap.waitForExistence(timeout: 30))
        note("result-deny-snapshot", snap.label)
        XCTAssertTrue(snap.label.contains("\"a\":null") && snap.label.contains("\"r\":null") && snap.label.contains("\"kg\":[]"), snap.label)
    }
}
