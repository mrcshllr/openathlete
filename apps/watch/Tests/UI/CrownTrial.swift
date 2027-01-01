import XCTest

final class CrownTrial: XCTestCase {
  func testA() { trial("dynamic 100000", ["-xRange", "100000"]) }
  func testB() { trial("dynamic 1000", ["-xRange", "1000"]) }
  func testC() { trial("fixed 10000", ["-xRange", "10000", "-xFixed", "YES"]) }
  func testD() { trial("fixed 100000", ["-xRange", "100000", "-xFixed", "YES"]) }

  private func trial(_ name: String, _ arguments: [String]) {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = ["-demoRecording"] + arguments
    let start = Date()
    app.launch()
    _ = app.staticTexts["page-1"].waitForExistence(timeout: 60)
    print("Test Case \(name): shown after \(Date().timeIntervalSince(start))")
    func page() -> String {
      app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'page-' OR identifier BEGINSWITH 'page-'"))
        .allElementsBoundByIndex.map { $0.identifier + $0.label }.joined(separator: ",")
    }
    for _ in 0..<12 {
      if app.staticTexts["page-200"].exists { break }
      XCUIDevice.shared.rotateDigitalCrown(delta: 1)
      sleep(1)
      print("Test Case \(name): \(page())")
    }
    let map = app.buttons["Karte vergrößern"]
    for delta: CGFloat in [-0.05, -0.1, -0.1, -0.2, -0.2, -0.3, -0.5, -0.5, 0.5, 0.2, 1] {
      let turned = Date()
      XCUIDevice.shared.rotateDigitalCrown(delta: delta)
      sleep(1)
      print("Test Case \(name): turn \(delta) -> \(map.value ?? "-") in \(Date().timeIntervalSince(turned))")
    }
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8))
      .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.8)))
    sleep(2)
    for delta: CGFloat in [-0.25, -0.25, -0.5, -0.5, -1, 1] {
      XCUIDevice.shared.rotateDigitalCrown(delta: delta)
      sleep(1)
      print("Test Case \(name): page turn \(delta) -> \(page())")
    }
  }
}
