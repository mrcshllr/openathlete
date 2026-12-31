import XCTest

@testable import OpenAthleteWatch

final class SettingsSyncTests: XCTestCase {
  private let suiteName = "SettingsSyncTests"
  private var defaults: UserDefaults!

  override func setUpWithError() throws {
    defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
    defaults.removePersistentDomain(forName: suiteName)
  }

  override func tearDown() {
    defaults.removePersistentDomain(forName: suiteName)
  }

  private func remote(_ fields: [[String]]) -> RemoteSportSettings {
    var value = RemoteSportSettings(.defaults(for: .running))
    value.pages = fields.map { .init(fields: $0) }
    return value
  }

  func testTakesWhatTheAppChanged() {
    let store = SettingsStore(defaults: defaults)
    let firstPage = store.settings(for: .running).pages[0].id
    var value = remote([["pace", "altitudeProfile"], ["clock"]])
    value.autoLapMeters = nil
    value.alarms.heartRateEnabled = true
    store.take(value, for: .running, sent: nil)

    let settings = SettingsStore(defaults: defaults).settings(for: .running)
    XCTAssertEqual(settings.pages.map(\.fields), [[.pace, .altitudeProfile], [.clock]])
    XCTAssertEqual(settings.pages.map(\.layout), [.two, .one])
    XCTAssertEqual(settings.pages[0].id, firstPage)
    XCTAssertNil(settings.autoLapMeters)
    XCTAssertTrue(settings.alarms.heartRateEnabled)
    XCTAssertTrue(store.unsent.isEmpty)
  }

  func testKeepsWhatOnlyTheWatchKnows() {
    let store = SettingsStore(defaults: defaults)
    XCTAssertFalse(store.settings(for: .hiking).hasEnduranceGps)
    XCTAssertFalse(store.settings(for: .hiking).loadsMapOnMobileData)
    store.update(.hiking) {
      $0.enduranceGps = true
      $0.mobileMapTiles = true
    }
    let sent = store.unsent[.hiking]
    // The server's answer does not name them
    store.take(RemoteSportSettings(.defaults(for: .hiking)), for: .hiking, sent: sent)

    let settings = SettingsStore(defaults: defaults).settings(for: .hiking)
    XCTAssertTrue(settings.hasEnduranceGps)
    XCTAssertTrue(settings.loadsMapOnMobileData)
  }

  func testKeepsAChangeUntilItIsSent() throws {
    let store = SettingsStore(defaults: defaults)
    store.update(.running) { $0.showMap = false }
    let sent = try XCTUnwrap(store.unsent[.running])
    XCTAssertEqual(store.revision, 1)
    // Also after a restart
    XCTAssertNotNil(SettingsStore(defaults: defaults).unsent[.running])

    // The server's older settings, fetched before the change went out
    store.take(remote([["clock"]]), for: .running, sent: nil)
    XCTAssertFalse(store.settings(for: .running).showMap)

    store.take(RemoteSportSettings(store.settings(for: .running)), for: .running, sent: sent)
    XCTAssertTrue(store.unsent.isEmpty)
    XCTAssertFalse(store.settings(for: .running).showMap)
  }

  func testAFieldOfANewerVersionKeepsTheRest() throws {
    let store = SettingsStore(defaults: defaults)
    store.take(remote([["someNewField", "pace"]]), for: .running, sent: nil)
    XCTAssertEqual(store.settings(for: .running).pages[0].fields, [.time, .pace])

    let page = try JSONDecoder().decode(
      DataPage.self, from: Data(#"{"layout":2,"fields":["someNewField","pace"]}"#.utf8))
    XCTAssertEqual(page.fields, [.time, .pace])
  }

  func testRouteSwitches() throws {
    let store = SettingsStore(defaults: defaults)
    XCTAssertTrue(store.settings(for: .hiking).hasWaypointLaps)
    XCTAssertTrue(store.settings(for: .hiking).hasOffRouteAlerts)
    var value = RemoteSportSettings(.defaults(for: .hiking))
    value.waypointLaps = false
    store.take(value, for: .hiking, sent: nil)
    XCTAssertFalse(store.settings(for: .hiking).hasWaypointLaps)
    // A server older than them answers without
    value.waypointLaps = nil
    value.offRouteAlerts = nil
    store.take(value, for: .hiking, sent: nil)
    XCTAssertFalse(store.settings(for: .hiking).hasWaypointLaps)
    XCTAssertTrue(store.settings(for: .hiking).hasOffRouteAlerts)
  }

  func testProfileAndClimbsOfARoute() throws {
    let store = SettingsStore(defaults: defaults)
    XCTAssertTrue(store.settings(for: .hiking).showsRouteProfile)
    XCTAssertTrue(store.settings(for: .hiking).hasClimbAlerts)
    var value = RemoteSportSettings(.defaults(for: .hiking))
    XCTAssertEqual(value.routeProfile, true)
    XCTAssertEqual(value.climbAlerts, true)
    value.routeProfile = false
    value.climbAlerts = false
    store.take(value, for: .hiking, sent: nil)
    XCTAssertFalse(store.settings(for: .hiking).showsRouteProfile)
    XCTAssertFalse(store.settings(for: .hiking).hasClimbAlerts)
    XCTAssertEqual(RemoteSportSettings(store.settings(for: .hiking)).climbAlerts, false)
    // A server older than them answers without
    value.routeProfile = nil
    value.climbAlerts = nil
    store.take(value, for: .hiking, sent: nil)
    XCTAssertFalse(store.settings(for: .hiking).showsRouteProfile)
    XCTAssertFalse(store.settings(for: .hiking).hasClimbAlerts)
  }

  func testWordBeforeSteepGround() {
    let store = SettingsStore(defaults: defaults)
    XCTAssertFalse(store.settings(for: .skiTouring).hasSteepAlerts)
    var value = RemoteSportSettings(.defaults(for: .skiTouring))
    XCTAssertEqual(value.steepAlerts, false)
    value.steepAlerts = true
    store.take(value, for: .skiTouring, sent: nil)
    XCTAssertTrue(store.settings(for: .skiTouring).hasSteepAlerts)
    value.steepAlerts = nil
    store.take(value, for: .skiTouring, sent: nil)
    XCTAssertTrue(store.settings(for: .skiTouring).hasSteepAlerts)
  }

  func testTurnsTheMap() {
    let store = SettingsStore(defaults: defaults)
    XCTAssertFalse(store.settings(for: .hiking).turnsMap, "North is up until it is chosen")
    store.update(.hiking) { $0.mapHeadingUp = true }
    // A server older than it answers without
    var value = remote([["clock"]])
    value.mapHeadingUp = nil
    store.take(value, for: .hiking, sent: store.unsent[.hiking])
    XCTAssertTrue(store.settings(for: .hiking).turnsMap)
    value.mapHeadingUp = false
    store.take(value, for: .hiking, sent: nil)
    XCTAssertFalse(store.settings(for: .hiking).turnsMap)
  }

  func testMapOverlay() {
    let store = SettingsStore(defaults: defaults)
    XCTAssertEqual(store.settings(for: .skiTouring).overlay, .none)
    store.update(.skiTouring) { $0.overlay = .slope }
    store.update(.skiTouring) { $0.season = .winter }
    // A server older than both answers without
    var value = remote([["clock"]])
    value.mapOverlay = nil
    value.mapSeason = nil
    store.take(value, for: .skiTouring, sent: store.unsent[.skiTouring])
    XCTAssertEqual(store.settings(for: .skiTouring).overlay, .slope)
    XCTAssertEqual(store.settings(for: .skiTouring).season, .winter)
    // One only a newer watch app knows draws nothing, and is not lost
    value.mapOverlay = "runout"
    store.take(value, for: .skiTouring, sent: nil)
    XCTAssertEqual(store.settings(for: .skiTouring).overlay, .none)
    XCTAssertEqual(RemoteSportSettings(store.settings(for: .skiTouring)).mapOverlay, "runout")
  }

  func testEachSportStartsWithItsMap() throws {
    let store = SettingsStore(defaults: defaults)
    XCTAssertEqual(store.settings(for: .roadBike).season, .bike)
    XCTAssertEqual(store.settings(for: .skiTouring).season, .winter)
    XCTAssertEqual(store.settings(for: .hiking).season, .summer)

    // Settings of a watch app from before the choice of a map
    store.update(.mountainBike) { $0.mapSeason = nil }
    XCTAssertEqual(SettingsStore(defaults: defaults).settings(for: .mountainBike).season, .bike)
    // One that was made stays
    store.update(.mountainBike) { $0.season = .summer }
    XCTAssertEqual(SettingsStore(defaults: defaults).settings(for: .mountainBike).season, .summer)
  }

  func testHiddenMapLayers() {
    let store = SettingsStore(defaults: defaults)
    XCTAssertEqual(store.settings(for: .roadBike).mapSetup, MapSetup(season: .bike))
    var value = RemoteSportSettings(.defaults(for: .roadBike))
    value.mapHiddenLayers = ["contours", "someNewLayer"]
    store.take(value, for: .roadBike, sent: nil)
    XCTAssertEqual(store.settings(for: .roadBike).mapSetup.hidden, [.contours])

    // Changed during a recording; what only a newer version knows is not lost
    store.update(.roadBike) { $0.mapSetup = $0.mapSetup.showing(.mtbRoutes, false) }
    XCTAssertEqual(
      RemoteSportSettings(store.settings(for: .roadBike)).mapHiddenLayers,
      ["contours", "mtbRoutes", "someNewLayer"])

    // A server older than it answers without
    value.mapHiddenLayers = nil
    store.take(value, for: .roadBike, sent: store.unsent[.roadBike])
    XCTAssertEqual(store.settings(for: .roadBike).mapSetup.hidden, [.contours, .mtbRoutes])
  }

  func testWaypointRadius() throws {
    let store = SettingsStore(defaults: defaults)
    // What the line alone gave before the setting
    XCTAssertEqual(store.settings(for: .hiking).waypointReach, 10)
    var value = RemoteSportSettings(.defaults(for: .hiking))
    XCTAssertEqual(value.waypointRadius, 10)
    value.waypointRadius = 50
    store.take(value, for: .hiking, sent: nil)
    XCTAssertEqual(store.settings(for: .hiking).waypointReach, 50)
    XCTAssertEqual(RemoteSportSettings(store.settings(for: .hiking)).waypointRadius, 50)
    // A server older than it answers without
    value.waypointRadius = nil
    store.take(value, for: .hiking, sent: nil)
    XCTAssertEqual(store.settings(for: .hiking).waypointReach, 50)
  }

  func testMapValues() throws {
    let store = SettingsStore(defaults: defaults)
    XCTAssertEqual(store.settings(for: .running).mapValues, [.distance, .ascent])
    store.update(.running) { $0.setMapFieldCount(3) }
    store.update(.running) { $0.mapValues[2] = .heartRate }
    XCTAssertEqual(store.settings(for: .running).mapValues, [.distance, .ascent, .heartRate])

    // A server older than them answers without: the watch keeps its own
    var value = remote([["clock"]])
    value.mapFields = nil
    store.take(value, for: .running, sent: store.unsent[.running])
    XCTAssertEqual(store.settings(for: .running).mapValues, [.distance, .ascent, .heartRate])

    // No room for a graphic, nor for a seventh value
    value.mapFields = ["altitudeProfile", "someNewField"] + Array(repeating: "pace", count: 6)
    store.take(value, for: .running, sent: nil)
    XCTAssertEqual(
      SettingsStore(defaults: defaults).settings(for: .running).mapValues,
      [.time, .time, .pace, .pace, .pace, .pace])
  }

  func testIntervalValues() {
    let store = SettingsStore(defaults: defaults)
    XCTAssertEqual(
      store.settings(for: .running).intervalValues,
      [.stepRemaining, .stepValue, .heartRate, .stepAverage])
    store.update(.running) { $0.setIntervalFieldCount(2) }
    store.update(.running) { $0.intervalValues[1] = .power }

    // A server older than them answers without: the watch keeps its own
    var value = remote([["clock"]])
    value.intervalFields = nil
    store.take(value, for: .running, sent: store.unsent[.running])
    XCTAssertEqual(store.settings(for: .running).intervalValues, [.stepRemaining, .power])

    value.intervalFields = ["lapBars", "cadence"]
    store.take(value, for: .running, sent: nil)
    XCTAssertEqual(
      SettingsStore(defaults: defaults).settings(for: .running).intervalValues, [.time, .cadence])
  }

  func testMapRowsHoldEveryValue() {
    for count in 1...SportSettings.maxMapFields {
      let rows = MapValuesGrid.rows(count)
      XCTAssertEqual(rows.flatMap { $0 }, Array(0..<count))
      XCTAssertLessThanOrEqual(rows.count, 2)
    }
  }

  /// The server refuses settings with a value left out
  func testUploadNamesEveryValue() throws {
    let upload = RemoteSettingsUpload(
      .defaults(for: .trailRunning), changedAt: Date(timeIntervalSince1970: 0))
    let json = try XCTUnwrap(
      JSONSerialization.jsonObject(with: JSONEncoder().encode(upload)) as? [String: Any])
    XCTAssertEqual(json["changedAt"] as? String, "1970-01-01T00:00:00.000Z")
    let settings = try XCTUnwrap(json["settings"] as? [String: Any])
    XCTAssertEqual(
      Set(settings.keys),
      ["pages", "autoLapMeters", "waypointLaps", "offRouteAlerts", "waypointRadius",
       "routeProfile", "climbAlerts", "steepAlerts", "showMap", "mapHeadingUp", "mapOverlay",
       "mapSeason", "mapHiddenLayers",
       "mapFields", "intervalFields", "intervalAlerts", "ngpWindow", "colouredValues", "alarms",
       "weatherPage", "weatherAlerts"])
    XCTAssertTrue(settings["autoLapMeters"] is NSNull)
    XCTAssertEqual((settings["pages"] as? [[String: Any]])?.first?.keys.sorted(), ["fields"])
    XCTAssertEqual((settings["alarms"] as? [String: Any])?.count, 6)
  }

  func testKeepsThePresetsOfTheApp() throws {
    let json = """
      {"presets":[{"watchPresetId":4,"name":"Wettkampf",
        "pages":[{"fields":["pace","fromTheFuture","lapBars"]}]}]}
      """
    let list = try JSONDecoder().decode(PagePresetList.self, from: Data(json.utf8))
    SettingsStore(defaults: defaults).take(list.presets)

    let preset = try XCTUnwrap(SettingsStore(defaults: defaults).presets.first)
    XCTAssertEqual(preset.name, "Wettkampf")
    XCTAssertEqual(preset.dataPages.map(\.fields), [[.pace, .time, .lapBars]])
    // Put in twice, they are two pages
    XCTAssertNotEqual(preset.dataPages[0].id, preset.dataPages[0].id)
  }
}
