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
        for label in ["Consent", "Do not consent"] where app.buttons[label].exists { app.buttons[label].tap(); break }
    }

    private func waitFor(_ what: String, _ timeout: TimeInterval, _ found: () -> Bool) {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            answerPrompts()
            if found() { return }
            Thread.sleep(forTimeInterval: 1)
        }
        XCTFail("Timed out waiting for \(what)")
    }

    func test1GameStartsWithTheBackedUpSave() {
        waitFor("the menu at level 9", 180) { button("Level 9").exists }
        keep("menu")
        button("Level 9").tap()
        waitFor("a level to start", 60) { button("Fire").exists }
        Thread.sleep(forTimeInterval: 5)
        keep("level")
    }

    func test2RewardedAdPaysOut() {
        waitFor("the free spin", 180) { button("Free spin").isHittable }
        button("Free spin").tap()
        waitFor("the wheel", 20) { button("Spin").exists }
        app.webViews.buttons.matching(NSPredicate(format: "label ==[c] 'SPIN'")).firstMatch.tap()
        waitFor("an ad offer (consent given, SDK started, test ad loaded)", 120) { button("One more spin").exists }
        keep("offer")
        button("One more spin").tap()
        waitFor("the ad to cover the game", 30) { !button("One more spin").isHittable }
        Thread.sleep(forTimeInterval: 35)
        keep("ad")
        // Closing the ad: Google's test ads label the button in a few ways.
        waitFor("the bonus spin after closing the ad", 60) {
            for label in ["Close Advertisement", "Close ad", "Close"] {
                let close = app.buttons[label].firstMatch
                if close.exists && close.isHittable { close.tap(); break }
            }
            return app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'bonus spin'")).firstMatch.exists
        }
    }
}
