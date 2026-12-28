import XCTest

/// Pictures of the sensors' views, with sensors that need no Bluetooth: the
/// simulator has none
final class SensorPageTests: XCTestCase {
  private let app = XCUIApplication()

  func testPairingAFootPod() {
    open(["-demoSensors", "-demoSensorsNone"])
    tapSensors()
    XCTAssertTrue(app.staticTexts["Laufsensor"].waitForExistence(timeout: 10))
    keep("Sensoren 1 leer")
    app.staticTexts["Laufsensor"].tap()
    XCTAssertTrue(app.staticTexts["Stryd"].waitForExistence(timeout: 10))
    keep("Sensoren 2 Suche")
    app.staticTexts["Stryd"].tap()
    XCTAssertTrue(app.switches["Leistung"].waitForExistence(timeout: 10))
    keep("Sensoren 3 Stryd")
  }

  func testPairedSensors() {
    open(["-demoSensors"])
    app.staticTexts["Laufen"].tap()
    XCTAssertTrue(app.staticTexts["Stryd bereit"].waitForExistence(timeout: 10))
    XCTAssertTrue(app.buttons["Start"].exists)
    keep("Sensoren 4 bereit")
    app.terminate()

    open(["-demoSensors"])
    tapSensors()
    XCTAssertTrue(app.staticTexts["Polar H10"].waitForExistence(timeout: 10))
    keep("Sensoren 5 Liste")
    app.staticTexts["Stryd"].tap()
    XCTAssertTrue(app.switches["Leistung"].waitForExistence(timeout: 10))
    app.swipeUp()
    app.swipeUp()
    sleep(1)
    keep("Sensoren 6 letzte Aufzeichnung")
  }

  func testMissingSensor() {
    open(["-demoSensors", "-demoSensorsLost"])
    app.staticTexts["Laufen"].tap()
    XCTAssertTrue(app.buttons["Trotzdem starten"].waitForExistence(timeout: 10))
    keep("Sensoren 7 fehlt")
    app.terminate()

    app.launchArguments = [
      "-demoSensors", "-demoSensorsLost", "-demoRecording", "-demoLayouts", "-demoPage", "4",
    ]
    app.launch()
    XCTAssertTrue(app.staticTexts["Stryd getrennt"].waitForExistence(timeout: 60))
    keep("Sensoren 8 getrennt")
  }

  func testBikeSensor() {
    open(["-demoSensors", "-demoSensorsBike"])
    tapSensors()
    XCTAssertTrue(app.staticTexts["Radsensor"].waitForExistence(timeout: 10))
    keep("Sensoren 9 alle drei")
    app.staticTexts["Wattmesser"].tap()
    XCTAssertTrue(app.switches["Kadenz"].waitForExistence(timeout: 10))
    XCTAssertFalse(app.switches["Pace"].exists)
    keep("Sensoren 10 Wattmesser")
    app.terminate()

    open(["-demoSensors", "-demoSensorsBike"])
    let bike = app.staticTexts["Rennrad"]
    // In short steps: a swipe runs past the middle of the list
    for _ in 0..<15 where !bike.exists || !bike.isHittable {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(
        forDuration: 0.05,
        thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)),
        withVelocity: .slow, thenHoldForDuration: 0.2)
    }
    bike.tap()
    XCTAssertTrue(app.staticTexts["Wattmesser bereit"].waitForExistence(timeout: 10))
    XCTAssertFalse(app.staticTexts["Stryd bereit"].exists)
    XCTAssertTrue(app.buttons["Start"].exists)
    keep("Sensoren 11 Rennrad")
  }

  private func open(_ arguments: [String]) {
    app.launchArguments = arguments
    app.launch()
    XCTAssertTrue(app.staticTexts["Laufen"].waitForExistence(timeout: 60))
  }

  private func tapSensors() {
    let link = app.staticTexts["Sensoren"]
    for _ in 0..<10 where !link.isHittable { app.swipeUp() }
    link.tap()
  }

  private func keep(_ name: String) {
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }
}
