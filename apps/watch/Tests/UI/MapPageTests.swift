import XCTest

/// The map page: a swipe and the Digital Crown lead to it, a swipe leads away,
/// the crown zooms, and a tap opens the map for a finger to move
final class MapPageTests: XCTestCase {
  private let app = XCUIApplication()
  private var map: XCUIElement { app.buttons["Karte verschieben"] }

  func testMapZoomsMovesAndASwipeLeavesIt() {
    app.launchArguments = ["-demoRecording"]
    app.launch()
    XCTAssertTrue(page(1).waitForExistence(timeout: 60))

    app.swipeLeft()
    XCTAssertTrue(page(2).waitForExistence(timeout: 5), "A swipe did not turn the page")
    app.swipeRight()
    XCTAssertTrue(page(1).waitForExistence(timeout: 5), "A swipe did not turn back")
    keep("1 Datenseite")

    turn("to the map", by: 1) { self.page(200).exists }
    // Time for the tiles of the simulator's network
    sleep(8)
    keep("2 Karte")

    turn("the map smaller", by: -0.5) { self.map.value as? String != "Zoomstufe 5 von 5" }
    let level = app.descendants(matching: .any)
      .matching(NSPredicate(format: "label BEGINSWITH 'Zoomstufe'")).firstMatch
    XCTAssertTrue(level.waitForExistence(timeout: 5), "Zooming did not show the scale")
    keep("3 Karte gezoomt")
    XCTAssertTrue(page(200).exists, "The crown left the map instead of zooming it")
    turn("the map larger", by: 0.5) { self.map.value as? String == "Zoomstufe 5 von 5" }

    map.tap()
    let done = app.buttons["Fertig"]
    XCTAssertTrue(done.waitForExistence(timeout: 5))
    let recenter = app.buttons["Zu meiner Position"]
    XCTAssertFalse(recenter.exists)
    // Sideways too: here it moves the map and must not turn the page
    let middle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
    for offset in [CGVector(dx: 60, dy: 0), CGVector(dx: 0, dy: -50), CGVector(dx: -40, dy: 0)] {
      middle.press(forDuration: 0.05, thenDragTo: middle.withOffset(offset))
      sleep(1)
      XCTAssertTrue(page(200).exists, "A drag by \(offset) turned the page")
      XCTAssertTrue(recenter.exists)
    }
    sleep(4)
    keep("4 Karte verschoben")
    recenter.tap()
    sleep(1)
    XCTAssertFalse(recenter.exists)
    done.tap()
    sleep(1)
    XCTAssertFalse(done.exists)

    app.swipeRight()
    XCTAssertTrue(page(4).waitForExistence(timeout: 5), "A swipe did not leave the map")
    keep("5 Zurück auf den Daten")
    // The crown must still belong to the pages after all of it
    turn("to the first pages", by: -1) { self.page(1).exists || self.page(0).exists }
  }

  private func page(_ tag: Int) -> XCUIElement { app.staticTexts["page-\(tag)"] }

  private func turn(_ goal: String, by delta: CGFloat, until reached: () -> Bool) {
    for _ in 0..<20 {
      if reached() { return }
      XCUIDevice.shared.rotateDigitalCrown(delta: delta)
      sleep(1)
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
