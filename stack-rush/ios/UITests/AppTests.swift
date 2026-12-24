import XCTest

/// Runs against the installed app, seeded by CI with a player whose best is 88 m in native storage.
final class AppTests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.charkwayteow1.swayheights")
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() {
        continueAfterFailure = false
        // CI opens the app before each test. A slow Mac can take minutes to start it, longer than launch() waits.
        app.activate()
    }

    private var firstSeen: [String: Date] = [:]
    private var answered: Set<String> = []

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
        // Each is tapped once, after its slide-in: closed screens stay listed, and a second tap
        // would land on the game behind them.
        for label in ["Continue", "Consent", "Save and close"] where !answered.contains(label) {
            let answer = app.buttons.matching(NSPredicate(format: "label ==[c] %@", label)).firstMatch
            guard answer.exists else { continue }
            let since = firstSeen[label] ?? Date()
            firstSeen[label] = since
            if Date().timeIntervalSince(since) > 3, poke(answer) { answered.insert(label) }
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
        waitFor("the menu with the saved record", 180) {
            app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS '88 m'")).firstMatch.exists && exactButton("Build").exists
        }
        keep("menu")
        tap(exactButton("Build"), until: "a run to start", 90) { exactButton("Pause").exists }
        for i in 0..<14 { // drop floors in the middle of the screen until the tower comes down
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            Thread.sleep(forTimeInterval: 1.4)
            if i == 1 || i == 5 { keep("run \(i)") }
        }
    }

    func test2RewardedAdPaysOut() {
        waitFor("the menu", 180) { exactButton("Build").isHittable }
        tap(exactButton("Today"), until: "the daily gift", 60) { button("Collect 60").exists }
        keep("today")
        tap(button("Collect 60"), until: "the gift", 60) { exactButton("Collect").exists }
        keep("gift")
        tap(exactButton("Collect"), until: "the offer (consent given, SDK started, test ad loaded)", 120) { button("Double your gift").exists }
        keep("offer")
        tap(button("Double your gift"), until: "the ad to cover the game", 60) { !button("Double your gift").isHittable }
        Thread.sleep(forTimeInterval: 35)
        keep("ad")
        // Closing the ad: Google's test ads differ in how they label the control, in its element type
        // and in how many they show, and some only respond in one spot. Try each in turn.
        var attempt = 0
        waitFor("the doubled gift after closing the ad", 90) {
            let labels = ["Close Advertisement", "Close ad", "Close"]
            let query = app.descendants(matching: .any).matching(NSPredicate(format: "label IN[c] %@", labels))
            let count = query.count
            if count > 0 {
                let closer = query.element(boundBy: attempt % count), round = attempt / count
                let seen = try? closer.snapshot()
                print("closing the ad, try \(attempt): \(count) controls, this one \(seen?.label ?? "unreadable") type \(seen?.elementType.rawValue ?? 0) at \(String(describing: seen?.frame)) hittable \(closer.isHittable)")
                // By turns: the control, the top right corner (some ads draw their real one there) and points on the control.
                switch round % 3 {
                case 0 where closer.isHittable: closer.tap()
                case 1: app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: app.frame.width - 28 - 14 * CGFloat(round / 3 % 3), dy: 73)).tap()
                default: poke(closer, at: [0.5, 0.95, 0.05][(round / 3) % 3])
                }
                attempt += 1
            }
            return app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'gift doubled'")).firstMatch.exists
        }
    }
}
