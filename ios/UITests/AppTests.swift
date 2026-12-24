import XCTest

/// Runs against the installed app, seeded by CI with a level 9 save in native storage.
final class AppTests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.charkwayteow1.physicsmayhem")
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private var firstSeen: [String: Date] = [:]
    private var answered: Set<String> = []

    override func setUp() {
        continueAfterFailure = false
        app.launch()
    }

    override func tearDown() {
        keep("end")
    }

    private func keep(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func button(_ text: String) -> XCUIElement {
        app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", text)).firstMatch
    }

    /// Consent and tracking prompts can come up at any point after launch.
    private func answerPrompts() {
        let deny = springboard.buttons["Ask App Not to Track"]
        if deny.exists { deny.tap() }
        // Google's consent screens, which differ by country: this Mac can be in the US or Europe.
        // Exact labels: the game's own button is "Continue · Level 9".
        // Each is tapped once, after its slide-in.
        for label in ["Continue", "Consent", "Save and close"] where !answered.contains(label) {
            let answer = app.buttons.matching(NSPredicate(format: "label ==[c] %@", label)).firstMatch
            // Google keeps unshown and closed screens in the list: only one that can be pressed counts.
            guard answer.exists, answer.isHittable else { firstSeen[label] = nil; continue }
            let since = firstSeen[label] ?? Date()
            firstSeen[label] = since
            if Date().timeIntervalSince(since) > 3, poke(answer) {
                answered.insert(label)
                print("consent: answered \(label)")
            }
        }
    }

    /// Taps where an element is, if it is there. Unlike tap(), it can't fail the test when the
    /// element disappears at that very moment. Wide controls are tapped at the given fraction.
    @discardableResult
    private func poke(_ element: XCUIElement, at x: CGFloat = 0.5) -> Bool {
        guard let frame = try? element.snapshot().frame, !frame.isEmpty else { return false }
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: frame.minX + frame.width * x, dy: frame.midY)).tap()
        return true
    }

    private func waitFor(_ what: String, _ timeout: TimeInterval, _ found: () -> Bool) {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            answerPrompts()
            if found() { return }
            Thread.sleep(forTimeInterval: 1)
        }
        XCTFail("Timed out waiting for \(what). On screen: \(onScreen())")
    }

    /// Every label on screen, on one line, so a failure explains itself in the CI summary.
    /// Uses one frozen snapshot, since the page keeps changing while it is read.
    private func onScreen() -> String {
        var labels: [String] = []
        func walk(_ e: XCUIElementSnapshot) {
            let hidden = e.frame.isEmpty ? " (no size)" : ""
            if !e.label.isEmpty && labels.last != e.label { labels.append(e.label + hidden) }
            e.children.forEach(walk)
        }
        for (name, target) in [("alerts", springboard.alerts.firstMatch), ("app", app)] where target.exists {
            labels.append("[\(name)]")
            if let snapshot = try? target.snapshot() { walk(snapshot) }
        }
        return labels.prefix(80).joined(separator: " | ")
    }

    /// Taps until it has an effect: a system prompt can come up at the same moment and take the first tap.
    private func tap(_ element: @autoclosure () -> XCUIElement, until what: String, _ timeout: TimeInterval, _ done: () -> Bool) {
        var last = Date.distantPast
        waitFor(what, timeout) {
            if done() { return true }
            if Date().timeIntervalSince(last) > 15, element().exists, element().isHittable { element().tap(); last = Date() }
            return false
        }
    }

    private func exactButton(_ text: String) -> XCUIElement {
        app.webViews.buttons.matching(NSPredicate(format: "label ==[c] %@", text)).firstMatch
    }

    func test1GameStartsWithTheBackedUpSave() {
        waitFor("the menu at level 9", 180) { button("Level 9").exists }
        keep("menu")
        tap(button("Level 9"), until: "a level to start", 150) { exactButton("Fire").exists }
        Thread.sleep(forTimeInterval: 5)
        keep("level")
    }

    func test2RewardedAdPaysOut() {
        waitFor("the free spin", 180) { button("Free spin").isHittable }
        tap(button("Free spin"), until: "the wheel", 60) { exactButton("Spin").exists }
        tap(exactButton("Spin"), until: "the prize", 60) { exactButton("Collect").exists }
        waitFor("an ad offer (consent given, SDK started, test ad loaded)", 120) { button("One more spin").exists }
        keep("offer")
        tap(button("One more spin"), until: "the ad to cover the game", 60) { !button("One more spin").isHittable }
        Thread.sleep(forTimeInterval: 35)
        keep("ad")
        // Closing the ad: Google's test ads differ in how they label the control, in its element type
        // and in how many they show, and some only respond in one spot. Try each in turn.
        var attempt = 0
        waitFor("the bonus spin after closing the ad", 90) {
            let labels = ["Close Advertisement", "Close ad", "Close"]
            let query = app.descendants(matching: .any).matching(NSPredicate(format: "label IN[c] %@", labels))
            let count = query.count
            if count > 0 {
                let closer = query.element(boundBy: attempt % count), round = attempt / count
                let seen = try? closer.snapshot()
                print("closing the ad, try \(attempt): \(count) controls, this one \(seen?.label ?? "unreadable") at \(String(describing: seen?.frame)) hittable \(closer.isHittable)")
                // By turns through the element itself and at a point on the screen.
                if round % 2 == 0, closer.isHittable { closer.tap() } else { poke(closer, at: [0.5, 0.95, 0.05][(round / 2) % 3]) }
                attempt += 1
            }
            return app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'bonus spin'")).firstMatch.exists
        }
    }
}
