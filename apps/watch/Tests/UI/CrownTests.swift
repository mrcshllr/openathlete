import XCTest

/// The Digital Crown turns the recording's pages, also away from the map
final class CrownTests: XCTestCase {
  func testCrownLeavesTheMapAgain() {
    let app = XCUIApplication()
    app.launchArguments = ["-demoRecording"]
    app.launch()
    XCTAssertTrue(app.staticTexts["page-1"].waitForExistence(timeout: 60))
    keep("1 Datenseite")

    turn(app, until: "page-200", by: 0.5)
    // Time for the tiles of the simulator's network
    sleep(8)
    keep("2 Karte")

    // A tap zooms; the crown must still belong to the pages after it
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap()
    sleep(4)
    keep("3 Karte nach Antippen")
    XCTAssertTrue(app.staticTexts["page-200"].exists)

    turn(app, until: "page-4", by: -0.5)
    keep("4 Zurück auf den Daten")
    turn(app, until: "page-1", by: -0.5)
  }

  private func turn(_ app: XCUIApplication, until page: String, by delta: CGFloat) {
    for _ in 0..<20 {
      if app.staticTexts[page].exists { return }
      XCUIDevice.shared.rotateDigitalCrown(delta: delta)
      sleep(1)
    }
    keep("Nicht erreicht: \(page)")
    XCTFail("The crown did not reach \(page)")
  }

  private func keep(_ name: String) {
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }
}
