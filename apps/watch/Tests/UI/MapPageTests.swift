import XCTest

/// The map page: a finger moves the map, buttons zoom, and the Digital Crown
/// still turns the recording's pages
final class MapPageTests: XCTestCase {
  func testMapMovesAndZoomsAndTheCrownLeavesIt() {
    let app = XCUIApplication()
    app.launchArguments = ["-demoRecording"]
    app.launch()
    XCTAssertTrue(app.staticTexts["page-1"].waitForExistence(timeout: 60))
    keep("1 Datenseite")

    // Half a rotation moves a page and lets it spring back
    turn("to the map", by: 1) { app.staticTexts["page-200"].exists }
    // Time for the tiles of the simulator's network
    sleep(8)
    keep("2 Karte")

    let recenter = app.buttons["Zu meiner Position"]
    XCTAssertFalse(recenter.exists)

    // Each direction moves the map; up and down must not turn the page
    let middle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.55, dy: 0.45))
    for offset in [CGVector(dx: 0, dy: -70), CGVector(dx: 50, dy: 0), CGVector(dx: 0, dy: 30)] {
      middle.press(forDuration: 0.05, thenDragTo: middle.withOffset(offset))
      sleep(1)
      XCTAssertTrue(app.staticTexts["page-200"].exists, "A drag by \(offset) turned the page")
      XCTAssertTrue(recenter.exists)
    }
    sleep(4)
    keep("3 Karte verschoben")

    recenter.tap()
    sleep(1)
    XCTAssertFalse(recenter.exists)

    XCTAssertTrue(app.descendants(matching: .any)["Zoomstufe 5 von 5"].exists)
    app.buttons["Verkleinern"].tap()
    app.buttons["Verkleinern"].tap()
    XCTAssertTrue(app.descendants(matching: .any)["Zoomstufe 3 von 5"].waitForExistence(timeout: 5))
    app.buttons["Vergrößern"].tap()
    XCTAssertTrue(app.descendants(matching: .any)["Zoomstufe 4 von 5"].waitForExistence(timeout: 5))
    sleep(4)
    keep("4 Karte gezoomt")

    // The crown must still belong to the pages after all of it
    turn("away from the map", by: -1) { !app.staticTexts["page-200"].exists }
    keep("5 Zurück auf den Daten")
    turn("to the first pages", by: -1) {
      app.staticTexts["page-1"].exists || app.staticTexts["page-0"].exists
    }
  }

  private func turn(_ goal: String, by delta: CGFloat, until reached: () -> Bool) {
    for _ in 0..<20 {
      if reached() { return }
      XCUIDevice.shared.rotateDigitalCrown(delta: delta)
      sleep(2)
    }
    if reached() { return }
    keep("Nicht erreicht: \(goal)")
    XCTFail("The crown did not turn \(goal)")
  }

  private func keep(_ name: String) {
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }
}
