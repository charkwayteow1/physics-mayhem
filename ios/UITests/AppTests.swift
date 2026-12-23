import StoreKitTest
import XCTest

/// Runs against the installed app, seeded by CI with a level 9 save in native storage.
final class AppTests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.charkwayteow1.physicsmayhem")
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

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
        // Google's consent screens. Exact labels: the game's own button is "Continue · Level 9".
        for label in ["Continue", "Consent"] {
            let answer = app.buttons.matching(NSPredicate(format: "label ==[c] %@", label)).firstMatch
            if answer.exists && answer.isHittable { answer.tap(); break }
        }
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
        // and in how many they show, and some only respond on one of them. Try each in turn.
        var attempt = 0
        waitFor("the bonus spin after closing the ad", 90) {
            let labels = ["Close Advertisement", "Close ad", "Close"]
            let closers = app.descendants(matching: .any)
                .matching(NSPredicate(format: "label IN[c] %@", labels)).allElementsBoundByIndex
                .filter { $0.exists && !$0.frame.isEmpty }
            if !closers.isEmpty {
                // A coordinate tap also works on controls that report themselves as not hittable.
                closers[attempt % closers.count].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
                attempt += 1
            }
            return app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'bonus spin'")).firstMatch.exists
        }
    }

    /// Buys, restores and refunds against Apple's local test store: no account, no money.
    func test3BuyRestoreAndRefund() throws {
        let config = try XCTUnwrap(Bundle(for: AppTests.self).url(forResource: "Purchases", withExtension: "storekit"))
        app.terminate()
        let session = try SKTestSession(contentsOf: config)
        session.resetToDefaultState()
        session.clearTransactions()
        session.disableDialogs = true
        app.launch()

        waitFor("the store link with Apple's price", 180) { button("Remove ads").isHittable }
        tap(button("Remove ads"), until: "the store", 60) { exactButton("Restore purchases").exists }
        keep("store")
        tap(exactButton("$3.98"), until: "the purchase", 90) { exactButton("Let's go").exists }
        keep("bought")
        let bought = try XCTUnwrap(session.allTransactions().first)
        XCTAssertEqual(bought.productIdentifier, "com.charkwayteow1.physicsmayhem.everything")

        tap(exactButton("Let's go"), until: "the menu", 60) { button("Shop").exists }
        XCTAssertFalse(button("Remove ads").exists, "nothing left to sell on the menu")
        tap(button("Shop"), until: "the shop", 60) { exactButton("Store").exists }
        tap(exactButton("Store"), until: "the store tab", 60) { exactButton("Owned").exists }
        tap(exactButton("Restore purchases"), until: "the restore", 90) {
            app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Purchases restored'")).firstMatch.exists
        }

        try session.refundTransaction(identifier: bought.identifier)
        waitFor("the refund to take it back", 90) { exactButton("$3.98").exists }
        keep("refunded")
    }
}
