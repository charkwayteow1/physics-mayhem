import StoreKitTest
import WebKit
import XCTest

/// Runs inside the app itself, the only place Apple's local test store reaches from the command
/// line. Buys, restores and refunds through the real buttons and StoreKit: no account, no money.
@MainActor
final class StoreTests: XCTestCase {
    private var web: WKWebView!

    private func find(in view: UIView) -> WKWebView? {
        (view as? WKWebView) ?? view.subviews.lazy.compactMap { self.find(in: $0) }.first
    }

    /// Runs a JavaScript expression and gives its value as text.
    private func js(_ expression: String) async -> String {
        await withCheckedContinuation { done in
            web.evaluateJavaScript("String(\(expression))") { value, error in
                done.resume(returning: value as? String ?? "error: \(String(describing: error))")
            }
        }
    }

    private func waitFor(_ what: String, _ expression: String, _ timeout: TimeInterval = 40) async throws {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if await js(expression) == "true" { return }
            try await Task.sleep(nanoseconds: 300_000_000)
        }
        let screen = await js("document.getElementById('ui')?.innerText.replace(/\\s+/g, ' ').slice(0, 900)")
        XCTFail("Timed out waiting for \(what). On screen: \(screen)")
        throw CancellationError()
    }

    private func priced(_ product: String) -> String {
        "/\\d/.test(document.querySelector('[data-do$=\".\(product)\"]')?.innerText)"
    }

    func testBuyRestoreAndRefund() async throws {
        let config = try XCTUnwrap(Bundle(for: StoreTests.self).url(forResource: "Purchases", withExtension: "storekit"))
        let session = try SKTestSession(contentsOf: config)
        session.resetToDefaultState()
        session.clearTransactions()
        session.disableDialogs = true

        for _ in 0..<60 where web == nil {
            let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
            web = windows.lazy.compactMap { self.find(in: $0) }.first
            try await Task.sleep(nanoseconds: 500_000_000)
        }
        XCTAssertNotNil(web)
        try await waitFor("the game to load", "!!window.game?.ui && !document.getElementById('loading')", 180)

        // Nobody is watching: without the 3D drawing, the simulator has time for everything else.
        _ = await js("game.view.renderer.setAnimationLoop(null)")
        _ = await js("game.ui.shop('store')")
        try await waitFor("Apple's prices", ["everything", "floors", "challenges", "noads"].map(priced).joined(separator: " && "))
        print("store: \(await js("[...document.querySelectorAll('.store .buy')].map(b => b.innerText).join(' ')"))")

        try await Task.sleep(nanoseconds: 1_000_000_000) // the game ignores taps for a moment after the prices appear
        // A fresh simulator can sign its first test purchases with a certificate it does not trust yet.
        // The game must refuse those, and let the player try again.
        _ = await js("(window.reasons = [], console.warn = (...a) => reasons.push(a.map(x => x?.message || x).join(' ')))")
        let done = "/everything is yours/i.test(document.querySelector('.reward h2')?.innerText)"
        for attempt in 1...10 {
            _ = await js("document.querySelector('[data-do$=\".everything\"]').click()")
            try await waitFor("an answer from Apple", "\(done) || document.querySelector('[data-do$=\".everything\"]')?.disabled === false", 90)
            if await js(done) == "true" { break }
            print("store: attempt \(attempt) refused: \(await js("reasons.at(-1)"))")
            session.clearTransactions()
            try await Task.sleep(nanoseconds: 5_000_000_000)
        }
        try await waitFor("the purchase", done, 5)
        let bought = try XCTUnwrap(session.allTransactions().first)
        XCTAssertEqual(bought.productIdentifier, "com.charkwayteow1.swayheights.everything")
        let loadout = await js("document.querySelectorAll('.reward').length === 1 && (game.ui.root, game.ui.shopFloors(game.save).split('Tap to load').length)")
        XCTAssertEqual(loadout, "8", "all eight floors can be loaded")

        _ = await js("game.ui.shop('store')")
        try await waitFor("all four to be owned", "document.querySelectorAll('.store .state.on').length === 4")
        _ = await js("game.restore()")
        try await waitFor("the restore", "/purchases restored/i.test(document.getElementById('note').innerText)")

        try session.refundTransaction(identifier: bought.identifier)
        try await waitFor("the refund to take it back", priced("everything"))
    }
}
