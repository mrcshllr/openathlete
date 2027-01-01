import XCTest

/// The map page: a swipe and the Digital Crown lead to it, the crown zooms, a
/// finger moves the map, a tap enlarges it, and a swipe over the values leaves
final class MapPageTests: XCTestCase {
  private let app = XCUIApplication()
  private var map: XCUIElement { app.buttons["Karte vergrößern"] }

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

    turn("the map smaller", by: -0.5) { self.map.value as? String != "Zoomstufe 17 von 17" }
    let level = app.descendants(matching: .any)
      .matching(NSPredicate(format: "label BEGINSWITH 'Zoomstufe'")).firstMatch
    XCTAssertTrue(level.waitForExistence(timeout: 5), "Zooming did not show the scale")
    keep("3 Karte gezoomt")
    XCTAssertTrue(page(200).exists, "The crown left the map instead of zooming it")
    turn("the map larger", by: 0.5) { self.map.value as? String == "Zoomstufe 17 von 17" }

    // A finger moves the map, sideways too, and must not turn the page
    let recenter = app.buttons["Zu meiner Position"]
    XCTAssertFalse(recenter.exists)
    dragMap(recenter)
    sleep(4)
    keep("4 Karte verschoben")
    recenter.tap()
    sleep(1)
    XCTAssertFalse(recenter.exists)
    dragMap(recenter)

    // Enlarged, the map stays where the finger left it
    map.tap()
    let done = app.buttons["Fertig"]
    XCTAssertTrue(done.waitForExistence(timeout: 5))
    XCTAssertTrue(recenter.exists)
    dragMap(recenter)
    sleep(4)
    keep("5 Große Karte")
    recenter.tap()
    sleep(1)
    XCTAssertFalse(recenter.exists)
    done.tap()
    sleep(1)
    XCTAssertFalse(done.exists)

    dragMap(recenter)
    // Over the values, a swipe turns the page, there and back: the weather is
    // beside the map
    swipeValues(from: 0.2, to: 0.9)
    XCTAssertTrue(page(400).waitForExistence(timeout: 5), "A swipe did not leave the map")
    keep("6 Zurück auf den Daten")
    app.swipeLeft()
    XCTAssertTrue(page(200).waitForExistence(timeout: 5))
    sleep(1)
    XCTAssertFalse(recenter.exists, "The map did not go back to the position")
    swipeValues(from: 0.2, to: 0.9)
    XCTAssertTrue(page(400).waitForExistence(timeout: 5), "A second swipe did not leave the map")
    // The crown must still belong to the pages after all of it
    turn("to the first pages", by: -1) { self.page(1).exists || self.page(0).exists }
  }

  /// Pictures of a recording with a route: its fields, line, profile, climbs
  /// and messages
  func testFollowsARoute() {
    app.launchArguments = ["-demoRecording", "-demoRoute"]
    app.launch()
    XCTAssertTrue(page(1).waitForExistence(timeout: 60))
    XCTAssertTrue(app.staticTexts["WP-ETE"].exists || app.otherElements["Wegpunkt ETE (Restzeit)"].exists)
    keep("Route 1 Felder")
    turn("to the map", by: 1) { self.page(200).exists }
    sleep(8)
    keep("Route 2 Karte")

    for (argument, name) in [("-demoWaypoint", "Route 3 Wegpunkt"), ("-demoOffRoute", "Route 4 Abseits")] {
      app.terminate()
      app.launchArguments = ["-demoRecording", "-demoRoute", argument]
      app.launch()
      XCTAssertTrue(page(1).waitForExistence(timeout: 60))
      keep(name)
    }

    // The profile of the route and the climb the athlete is on
    let pages: [(Int, String, String, [String])] = [
      (300, "Demo", "Route 5 Profil", []), (301, "Anstieg bis Hochthörle", "Route 6 Anstieg", []),
      (301, "Abschnitt bis Törlbach", "Route 9 Anstieg gezoomt", ["-demoClimbZoom"]),
    ]
    for (number, title, name, extra) in pages {
      app.terminate()
      app.launchArguments = ["-demoRecording", "-demoRoute", "-demoPage", "\(number)"] + extra
      app.launch()
      XCTAssertTrue(page(number).waitForExistence(timeout: 60))
      XCTAssertTrue(app.staticTexts[title].waitForExistence(timeout: 5), "No \(title) on \(name)")
      keep(name)
    }
    for (argument, name) in [
      ("-demoClimb", "Route 7 Anstieg beginnt"), ("-demoClimbed", "Route 8 Anstieg geschafft"),
      ("-demoSteep", "Route 9 Steiles Gelände"),
    ] {
      app.terminate()
      app.launchArguments = ["-demoRecording", "-demoRoute", argument]
      app.launch()
      XCTAssertTrue(page(1).waitForExistence(timeout: 60))
      keep(name)
    }
  }

  /// Pictures of the vector map at each zoom, and moved by a finger
  func testDrawsTheVectorMap() throws {
    let map = try XCTUnwrap(
      Bundle(for: Self.self).path(forResource: "zugspitze-map", ofType: "pmtiles"))
    app.launchArguments = ["-demoRecording", "-demoRoute", "-demoVectorMap", map]
    app.launch()
    XCTAssertTrue(page(1).waitForExistence(timeout: 60))
    turn("to the map", by: 1) { self.page(200).exists }
    sleep(4)
    XCTAssertEqual(self.map.value as? String, "Zoomstufe 21 von 25", "Not the vector map")
    keep("Vektor 17")
    // A short turn of the simulator's crown springs back, a long one passes
    // several steps at once: as far as the first that zooms
    var levels: Set<String> = ["Zoomstufe 21 von 25"]
    var delta: CGFloat = -0.12
    for _ in 0..<30 {
      XCUIDevice.shared.rotateDigitalCrown(delta: delta)
      sleep(2)
      guard let level = self.map.value as? String, levels.insert(level).inserted else {
        delta = max(-0.5, delta * 1.3)
        continue
      }
      keep("Vektor \(level)")
      if level.hasPrefix("Zoomstufe 1 ") { break }
    }
    XCTAssertGreaterThan(levels.count, 1, "The crown did not zoom")
    // 1, 5, 9 … are the whole levels
    let steps = levels.compactMap { $0.split(separator: " ").dropFirst().first.flatMap { Int($0) } }
    XCTAssertTrue(steps.contains { $0 % 4 != 1 }, "The crown zoomed in whole levels only: \(steps)")
    dragMap(app.buttons["Zu meiner Position"])
    sleep(2)
    keep("Vektor verschoben")
    self.map.tap()
    XCTAssertTrue(app.buttons["Fertig"].waitForExistence(timeout: 5))
    sleep(3)
    keep("Vektor groß")
  }

  /// Pictures of the map turned to where the athlete is heading, and back
  func testTurnsTheMapToTheHeading() throws {
    let map = try XCTUnwrap(
      Bundle(for: Self.self).path(forResource: "zugspitze-map", ofType: "pmtiles"))
    app.launchArguments = [
      "-demoRecording", "-demoRoute", "-demoHeadingUp", "-demoVectorMap", map,
    ]
    app.launch()
    XCTAssertTrue(page(1).waitForExistence(timeout: 60))
    turn("to the map", by: 1) { self.page(200).exists }
    sleep(4)
    keep("Gehrichtung 1 Kartenseite")
    dragMap(app.buttons["Zu meiner Position"])
    self.map.tap()
    let toNorth = app.buttons["Karte nach Norden ausrichten"]
    XCTAssertTrue(toNorth.waitForExistence(timeout: 5))
    sleep(3)
    keep("Gehrichtung 2 Große Karte verschoben")
    toNorth.tap()
    XCTAssertTrue(app.buttons["Karte in Gehrichtung drehen"].waitForExistence(timeout: 5))
    sleep(3)
    keep("Gehrichtung 3 Norden oben")
  }

  /// Pictures of the slope over the map, its choice and its fields
  func testShowsTheSlope() throws {
    let map = try XCTUnwrap(
      Bundle(for: Self.self).path(forResource: "zugspitze-map", ofType: "pmtiles"))
    app.launchArguments = [
      "-demoRecording", "-demoSlope", "-demoWinter", "-demoVectorMap", map,
    ]
    app.launch()
    XCTAssertTrue(page(1).waitForExistence(timeout: 60))
    turn("to the map", by: 1) { self.page(200).exists }
    sleep(4)
    keep("Hangneigung 1 Kartenseite")
    self.map.tap()
    let layers = app.buttons["Karte einstellen"]
    XCTAssertTrue(layers.waitForExistence(timeout: 5))
    for _ in 0..<3 {
      XCUIDevice.shared.rotateDigitalCrown(delta: -0.3)
      sleep(1)
    }
    sleep(3)
    keep("Hangneigung 2 Große Karte")
    layers.tap()
    XCTAssertTrue(app.buttons["Vektorkarte"].waitForExistence(timeout: 5))
    keep("Hangneigung 3 Einstellungen")
    scroll(to: app.buttons["Keine"])
    app.buttons["Keine"].tap()
    closeSetup()
    XCTAssertTrue(layers.waitForExistence(timeout: 5))
    sleep(3)
    keep("Hangneigung 4 Ohne")
  }

  /// Pictures of the avalanche bulletin over the map: a valid one, one of the
  /// day before yesterday with its warning, and none once they are too old
  func testShowsTheAvalancheBulletin() throws {
    let bundle = Bundle(for: Self.self)
    let map = try XCTUnwrap(bundle.path(forResource: "zugspitze-map", ofType: "pmtiles"))
    let bulletins = try XCTUnwrap(bundle.path(forResource: "avalanche-demo", ofType: "json"))
    for (age, words) in [
      // Which of the days' levels depends on the hour
      (0, "Stufe "), (3, "vorgestern, abgelaufen"), (4, "Kein aktueller Lagebericht"),
    ] {
      app.terminate()
      app.launchArguments = [
        "-demoRecording", "-demoAvalancheMap", "-demoVectorMap", map, "-demoAvalanche", bulletins,
        "-demoAvalancheAge", "\(age)",
      ]
      app.launch()
      XCTAssertTrue(page(1).waitForExistence(timeout: 60))
      turn("to the map", by: 1) { self.page(200).exists }
      sleep(4)
      // On the large map it is a button, which leads to the bulletin
      let note = app.descendants(matching: .any)
        .matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
      keep("Lawinen \(age) Kartenseite")
      self.map.tap()
      XCTAssertTrue(app.buttons["Karte einstellen"].waitForExistence(timeout: 5))
      XCTAssertTrue(note.waitForExistence(timeout: 10), "No word that the bulletin is: \(words)")
      sleep(3)
      keep("Lawinen \(age) Große Karte")
    }
  }

  /// During a recording: the map set up and the bulletin read, from the
  /// controls and from the large map, and the crown back at the map after both
  func testSetsUpTheMapAndReadsTheBulletin() throws {
    let bundle = Bundle(for: Self.self)
    let map = try XCTUnwrap(bundle.path(forResource: "zugspitze-map", ofType: "pmtiles"))
    let bulletins = try XCTUnwrap(bundle.path(forResource: "avalanche-demo", ofType: "json"))
    app.launchArguments = [
      "-demoRecording", "-demoAvalancheMap", "-demoVectorMap", map, "-demoAvalanche", bulletins,
    ]
    app.launch()
    XCTAssertTrue(page(1).waitForExistence(timeout: 60))
    app.swipeRight()
    XCTAssertTrue(page(0).waitForExistence(timeout: 5))
    keep("Einstellen 1 Steuerung")
    app.buttons["Lawinen"].tap()
    XCTAssertTrue(app.navigationBars["Lagebericht"].waitForExistence(timeout: 5))
    keep("Einstellen 2 Lagebericht")
    app.navigationBars.buttons.firstMatch.tap()

    XCTAssertTrue(app.buttons["Karte"].waitForExistence(timeout: 5))
    app.buttons["Karte"].tap()
    let bike = app.buttons["Bike"]
    XCTAssertTrue(app.buttons["Vektorkarte"].waitForExistence(timeout: 5))
    keep("Einstellen 3 Karte")
    scroll(to: bike)
    bike.tap()
    let contours = app.switches["Höhenlinien"]
    scroll(to: contours)
    contours.tap()
    keep("Einstellen 4 Ebenen")
    closeSetup()
    XCTAssertTrue(page(0).waitForExistence(timeout: 5))

    turn("to the map", by: 1) { self.page(200).exists }
    sleep(4)
    keep("Einstellen 5 Bikekarte ohne Höhenlinien")
    self.map.tap()
    let setUp = app.buttons["Karte einstellen"]
    XCTAssertTrue(setUp.waitForExistence(timeout: 5))
    setUp.tap()
    XCTAssertTrue(app.buttons["Vektorkarte"].waitForExistence(timeout: 5))
    closeSetup()
    XCTAssertTrue(setUp.waitForExistence(timeout: 5))
    let zoom = app.descendants(matching: .any)
      .matching(NSPredicate(format: "label BEGINSWITH 'Zoomstufe'")).firstMatch
    let before = zoom.label
    turn("the large map after its settings", by: -0.3) { zoom.label != before }
  }

  /// While the bar changes its look over a scrolled list, its button is there
  /// twice or not at all
  private func closeSetup() {
    sleep(2)
    let close = app.buttons.matching(identifier: "Karte übernehmen").firstMatch
    if !close.waitForExistence(timeout: 5) {
      keep("Kein Haken")
      app.swipeDown()
    }
    close.tap()
  }

  /// A list holds only the rows in sight, and a drag carries on after the
  /// finger is gone: in small steps, and back up when it went past the row
  private func scroll(to element: XCUIElement) {
    let middle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.65))
    for step: CGFloat in [-45, 45] {
      for _ in 0..<30 {
        if element.exists, element.isHittable { return }
        middle.press(
          forDuration: 0.05, thenDragTo: middle.withOffset(CGVector(dx: 0, dy: step)))
        usleep(400_000)
      }
    }
    keep("Nicht gefunden: \(element)")
  }

  private func page(_ tag: Int) -> XCUIElement { app.staticTexts["page-\(tag)"] }

  private func dragMap(_ recenter: XCUIElement) {
    let middle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
    for offset in [CGVector(dx: 60, dy: 0), CGVector(dx: 0, dy: -40), CGVector(dx: -80, dy: 0)] {
      middle.press(forDuration: 0.05, thenDragTo: middle.withOffset(offset))
      sleep(1)
      XCTAssertTrue(page(200).exists, "A drag by \(offset) turned the page")
      XCTAssertTrue(recenter.exists, "A drag by \(offset) did not move the map")
    }
  }

  private func swipeValues(from start: CGFloat, to end: CGFloat) {
    app.coordinate(withNormalizedOffset: CGVector(dx: start, dy: 0.8))
      .press(
        forDuration: 0.05,
        thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: end, dy: 0.8)))
  }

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
