import Foundation
import Observation

/// How many fields a page shows, and how they are arranged
enum PageLayout: Int, CaseIterable, Codable, Identifiable {
  case one = 1, two = 2, three = 3, four = 4, five = 5, six = 6, seven = 7, eight = 8
  var id: Int { rawValue }
  var title: String { rawValue == 1 ? "1 Feld" : "\(rawValue) Felder" }
}

/// One data page: a layout and its fields, in reading order
struct DataPage: Codable, Identifiable, Hashable {
  var id = UUID()
  var layout: PageLayout
  var fields: [DataField]
  /// How the fields share the page; nil is the number's usual arrangement
  var rows: [PageRow]?
  /// How each field is drawn, in the order of the fields; nil is as usual
  var styles: [FieldStyle?]?

  func style(_ slot: Int) -> FieldStyle? {
    guard let styles, styles.indices.contains(slot) else { return nil }
    return styles[slot]
  }

  /// Another field in a slot: what the old one was drawn like goes with it
  mutating func set(_ field: DataField, at slot: Int) {
    guard fields.indices.contains(slot) else { return }
    if fields[slot] != field, styles?.indices.contains(slot) == true { styles?[slot] = nil }
    fields[slot] = field
  }

  init(_ fields: [DataField]) {
    let layout = PageLayout.allCases.first { $0.rawValue >= fields.count } ?? .eight
    self.layout = layout
    self.fields = fields
    fit()
  }

  /// A field this version does not know shows the time: one of them must not
  /// make every setting unreadable
  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    id = try container.decodeIfPresent(UUID.self, forKey: .id) ?? UUID()
    layout = try container.decode(PageLayout.self, forKey: .layout)
    fields = try container.decode([String].self, forKey: .fields)
      .map { DataField(rawValue: $0) ?? .time }
    // Neither may cost the page: without them it has its usual look
    rows = (try? container.decodeIfPresent([PageRow].self, forKey: .rows)) ?? nil
    styles = (try? container.decodeIfPresent([FieldStyle?].self, forKey: .styles)) ?? nil
    fitRows()
  }

  /// As many fields as the layout holds, filled with the time if short
  mutating func fit() {
    if fields.count > layout.rawValue {
      fields = Array(fields.prefix(layout.rawValue))
    }
    while fields.count < layout.rawValue { fields.append(.time) }
    if let styles, styles.count > fields.count { self.styles = Array(styles.prefix(fields.count)) }
    fitRows()
  }

  /// Rows for another number of fields give way to the usual arrangement
  mutating func fitRows() {
    guard let rows else { return }
    let fits = rows.allSatisfy { (1...PageRow.maxFields).contains($0.count) }
    if !fits || rows.map(\.count).reduce(0, +) != fields.count { self.rows = nil }
  }

  /// Pages saved while 5 and 7 fields had their single field on top: it was
  /// the first of the list and is now the last, so it stays the single one
  mutating func moveSingleFieldLast() {
    guard layout == .five || layout == .seven, fields.count == layout.rawValue else { return }
    fields.append(fields.removeFirst())
  }
}

/// Vibrations when a value leaves a range, outside planned sessions too
struct AlarmSettings: Codable, Hashable {
  var heartRateEnabled = false
  var heartRateLow: Double = 110
  var heartRateHigh: Double = 165
  var paceEnabled = false
  /// Seconds per kilometer: slower than this vibrates
  var paceSlowest: Double = 360
  /// Seconds per kilometer: faster than this vibrates
  var paceFastest: Double = 270
}

struct SportSettings: Codable, Hashable {
  static let maxPages = 5
  static let ngpWindows = [3, 5, 10]

  var pages: [DataPage]
  /// Meters; nil switches the automatic lap off
  var autoLapMeters: Double?
  var showMap = true
  /// Vibrate at each step of a planned session and when off its target
  var intervalAlerts = true
  var alarms = AlarmSettings()
  /// Minutes of the rolling NGP; optional so older settings still decode
  var ngpWindow: Int?

  var ngpMinutes: Int { ngpWindow ?? 5 }

  /// Steps or turns a minute to stay within, for the field with the band
  var cadenceLow: Double?
  var cadenceHigh: Double?

  func cadenceBand(for sport: Sport) -> TargetBand {
    let usual: (low: Double, high: Double)
    switch sport.kind {
    case .run: usual = (170, 180)
    case .bike: usual = (85, 95)
    case .ski: usual = (50, 60)
    case .walk: usual = (105, 120)
    }
    let low = cadenceLow ?? usual.low
    return TargetBand(low: low, high: max(low + 1, cadenceHigh ?? usual.high))
  }

  /// The range of the heart rate alarm, on or off
  var heartRateBand: TargetBand {
    TargetBand(low: alarms.heartRateLow, high: max(alarms.heartRateLow + 1, alarms.heartRateHigh))
  }

  /// The range of the pace alarm, on or off, as speeds
  var paceBand: TargetBand? {
    guard alarms.paceFastest > 0, alarms.paceSlowest > alarms.paceFastest else { return nil }
    return TargetBand(low: 1000 / alarms.paceSlowest, high: 1000 / alarms.paceFastest)
  }

  /// Each quantity in its own colour; optional for the same reason
  var colouredValues: Bool?

  /// On a route, a lap at each of its waypoints in place of the automatic one
  var waypointLaps: Bool?
  var hasWaypointLaps: Bool { waypointLaps ?? true }

  /// Metres around a waypoint within which it counts as reached. The
  /// smallest is what the route's line alone gives.
  static let waypointRadii: [Double] = [10, 25, 50, 100]
  var waypointRadius: Double?
  var waypointReach: Double { waypointRadius ?? Self.waypointRadii[0] }

  /// Vibrate when leaving the route, and back on it
  var offRouteAlerts: Bool?
  var hasOffRouteAlerts: Bool { offRouteAlerts ?? true }

  /// On a route, the pages with its height profile and with its climbs
  var routeProfile: Bool?
  var showsRouteProfile: Bool { routeProfile ?? true }

  /// A word and a vibration at the foot and at the top of a route's climbs
  var climbAlerts: Bool?
  var hasClimbAlerts: Bool { climbAlerts ?? true }

  /// The same before a route passes steep ground. Off unless asked for: a
  /// summer path in the Alps passes much of it.
  var steepAlerts: Bool?
  var hasSteepAlerts: Bool { steepAlerts ?? false }

  /// The page with the weather, and its line beside the controls
  var weatherPage: Bool?
  var showsWeather: Bool { weatherPage ?? true }

  /// A word and a vibration before rain, snow, strong gusts and thunderstorms
  var weatherAlerts: Bool?
  var hasWeatherAlerts: Bool { weatherAlerts ?? true }

  /// Whether the recording needs a forecast at all
  var usesWeather: Bool {
    let shown = pages.flatMap(\.fields) + (showMap ? mapValues : []) + intervalValues
    return showsWeather || hasWeatherAlerts || shown.contains { $0.categories.contains(.weather) }
  }

  /// The map turns with the athlete; else north stays up
  var mapHeadingUp: Bool?
  var turnsMap: Bool { mapHeadingUp ?? false }

  /// What lies over the vector map, by its name: one only a newer version
  /// knows must not make every setting unreadable
  var mapOverlay: String?
  var overlay: MapOverlay {
    get { mapOverlay.flatMap(MapOverlay.init) ?? .none }
    set { mapOverlay = newValue.rawValue }
  }

  /// The vector map's look for summer, winter or the bike, stored as the overlay
  var mapSeason: String?
  var season: MapSeason {
    get { mapSeason.flatMap(MapSeason.init) ?? .summer }
    set { mapSeason = newValue.rawValue }
  }

  /// What the vector map leaves out, by the layers' names
  var mapHiddenLayers: [String]?

  var mapSetup: MapSetup {
    get {
      MapSetup(
        season: season, overlay: overlay,
        hidden: Set((mapHiddenLayers ?? []).compactMap(MapLayer.init)))
    }
    set {
      if newValue.season != season { season = newValue.season }
      if newValue.overlay != overlay { overlay = newValue.overlay }
      // Those only a newer version knows stay
      let unknown = (mapHiddenLayers ?? []).filter { MapLayer(rawValue: $0) == nil }
      mapHiddenLayers =
        MapLayer.allCases.filter(newValue.hidden.contains).map(\.rawValue) + unknown
    }
  }

  /// Whether the recording shows how steep the ground is
  var showsTerrainSlope: Bool {
    let shown = pages.flatMap(\.fields) + (showMap ? mapValues : []) + intervalValues
    return shown.contains { $0 == .slopeHere || $0 == .slopeAround }
  }

  /// Both only on this watch, the server does not keep them:
  /// The position with less effort, for the long days. Less exact.
  var enduranceGps: Bool?
  var hasEnduranceGps: Bool { enduranceGps ?? false }

  /// During a recording, map tiles come over mobile data too. Off, the map
  /// shows what the watch has, and loads over Wi-Fi or the iPhone.
  var mobileMapTiles: Bool?
  var loadsMapOnMobileData: Bool { mobileMapTiles ?? false }

  static let maxMapFields = 6
  static let defaultMapFields: [DataField] = [.distance, .ascent]

  /// The values under the map, by their fields' names: a name only a newer
  /// version knows must not make every setting unreadable. Optional so older
  /// settings still decode.
  var mapFields: [String]?

  /// What stands under the map, 1 to 6 figures. There is no room for a
  /// graphic, so one shows the time, as an unknown field does.
  var mapValues: [DataField] {
    get { Self.figures(mapFields, max: Self.maxMapFields) ?? Self.defaultMapFields }
    set { mapFields = newValue.prefix(Self.maxMapFields).map(\.rawValue) }
  }

  /// That many values under the map: the last ones go, or the time fills up
  mutating func setMapFieldCount(_ count: Int) {
    var fields = Array(mapValues.prefix(max(1, count)))
    while fields.count < count { fields.append(.time) }
    mapValues = fields
  }

  static let maxIntervalFields = 6
  static let defaultIntervalFields: [DataField] = [
    .stepRemaining, .stepValue, .heartRate, .stepAverage,
  ]

  /// The values of the interval page, stored as those under the map
  var intervalFields: [String]?

  /// What stands under the target on the interval page, 1 to 6 figures
  var intervalValues: [DataField] {
    get {
      Self.figures(intervalFields, max: Self.maxIntervalFields) ?? Self.defaultIntervalFields
    }
    set { intervalFields = newValue.prefix(Self.maxIntervalFields).map(\.rawValue) }
  }

  /// That many values on the interval page: the last go, or the time fills up
  mutating func setIntervalFieldCount(_ count: Int) {
    var fields = Array(intervalValues.prefix(max(1, count)))
    while fields.count < count { fields.append(.time) }
    intervalValues = fields
  }

  private static func figures(_ names: [String]?, max: Int) -> [DataField]? {
    guard let names, !names.isEmpty else { return nil }
    return names.prefix(max).map {
      guard let field = DataField(rawValue: $0), !field.isGraphic else { return .time }
      return field
    }
  }

  /// The map that suits the sport, until another is chosen
  static func defaultSeason(for sport: Sport) -> MapSeason {
    switch sport.kind {
    case .bike: return .bike
    case .ski: return .winter
    case .run, .walk: return .summer
    }
  }

  static func defaults(for sport: Sport) -> SportSettings {
    var settings = defaultPages(for: sport)
    settings.season = defaultSeason(for: sport)
    return settings
  }

  /// Pages like a Suunto or Garmin default for the sport
  private static func defaultPages(for sport: Sport) -> SportSettings {
    switch sport.kind {
    case .run:
      return SportSettings(
        pages: [
          DataPage([.heartRate, .pace, .distance, .time, .lapPace, .averagePace]),
          DataPage([.gradeAdjustedPace, .normalizedGradedPaceRolling, .normalizedGradedPace, .power,
                    .cadence, .lapNormalizedGradedPace]),
          DataPage([.altitude, .ascent, .verticalSpeed, .grade, .descent, .averageAscentSpeed]),
          DataPage([.lapNumber, .lapTime, .lapDistance, .lapPace, .lapHeartRate, .lapPower,
                    .lastLapTime, .lastLapPace]),
        ],
        autoLapMeters: sport == .trailRunning ? nil : 1000)
    case .bike:
      return SportSettings(
        pages: [
          DataPage([.speed, .heartRate, .distance, .time, .averageSpeed, .ascent]),
          DataPage([.power3s, .normalizedPower, .averagePower, .cadence]),
          DataPage([.altitude, .grade, .verticalSpeed, .ascent]),
          DataPage([.lapNumber, .lapTime, .lapDistance, .lapSpeed]),
        ],
        autoLapMeters: 5000)
    case .ski:
      return SportSettings(
        pages: [
          DataPage([.heartRate, .speed, .distance, .time, .ascent, .descent]),
          DataPage([.altitude, .verticalSpeed, .averageAscentSpeed, .grade]),
          DataPage([.lapNumber, .lapTime, .lapAscent, .lapAscentSpeed]),
        ],
        autoLapMeters: nil)
    case .walk:
      return SportSettings(
        pages: [
          DataPage([.time, .distance, .heartRate, .ascent, .altitude, .averagePace]),
          DataPage([.verticalSpeed, .averageAscentSpeed, .grade, .descent]),
          DataPage([.clock, .calories, .elapsedTime]),
        ],
        autoLapMeters: nil)
    }
  }
}

/// The settings of every sport, kept on the watch and shared with the server,
/// where the OpenAthlete app changes them too (see Account.syncSettings)
@Observable
final class SettingsStore {
  static let shared = SettingsStore()

  private(set) var settings: [Sport: SportSettings] = [:]
  private let defaults: UserDefaults
  private let key = "sportSettings.v2"
  /// Up to here the single field of 5 and 7 was the first of its page
  private let singleFirstKey = "sportSettings.v1"

  /// When the sports changed on this watch that the server does not have yet
  private(set) var unsent: [Sport: Date] = [:]
  private let unsentKey = "sportSettings.unsent"
  /// Counts the changes made on the watch, to send them once they settle
  private(set) var revision = 0

  /// Saved in the app; kept for when the watch has no network
  private(set) var presets: [PagePreset] = []
  private let presetsKey = "pagePresets"

  func take(_ presets: [PagePreset]) {
    guard presets != self.presets else { return }
    self.presets = presets
    defaults.set(try? JSONEncoder().encode(presets), forKey: presetsKey)
  }

  init(defaults: UserDefaults = .standard) {
    self.defaults = defaults
    if let data = defaults.data(forKey: presetsKey) {
      presets = (try? JSONDecoder().decode([PagePreset].self, from: data)) ?? []
    }
    if let stored = read(key) {
      settings = stored
    } else if var stored = read(singleFirstKey) {
      for sport in stored.keys {
        for index in stored[sport]!.pages.indices {
          stored[sport]!.pages[index].moveSingleFieldLast()
        }
      }
      settings = stored
      save()
    }
    // The defaults are built once here, not on each read: every build gives
    // its pages new ids, and the page editor finds its page by id
    for sport in Sport.allCases where settings[sport] == nil {
      settings[sport] = .defaults(for: sport)
    }
    // Settings from before the choice of a map
    for sport in Sport.allCases where settings[sport]?.mapSeason == nil {
      settings[sport]?.season = SportSettings.defaultSeason(for: sport)
    }
    for (raw, date) in defaults.dictionary(forKey: unsentKey) as? [String: Date] ?? [:] {
      if let sport = Sport(rawValue: raw) { unsent[sport] = date }
    }
  }

  private func read(_ key: String) -> [Sport: SportSettings]? {
    guard let data = defaults.data(forKey: key),
      let stored = try? JSONDecoder().decode([String: SportSettings].self, from: data)
    else { return nil }
    return Dictionary(
      uniqueKeysWithValues: stored.compactMap { raw, value in
        Sport(rawValue: raw).map { ($0, value) }
      })
  }

  func settings(for sport: Sport) -> SportSettings {
    settings[sport] ?? .defaults(for: sport)
  }

  func update(_ sport: Sport, _ change: (inout SportSettings) -> Void) {
    var value = settings(for: sport)
    change(&value)
    if value.pages.count > SportSettings.maxPages {
      value.pages = Array(value.pages.prefix(SportSettings.maxPages))
    }
    if value.pages.isEmpty { value.pages = [SportSettings.defaults(for: sport).pages[0]] }
    for index in value.pages.indices { value.pages[index].fit() }
    settings[sport] = value
    changed(sport)
  }

  func reset(_ sport: Sport) {
    settings[sport] = .defaults(for: sport)
    changed(sport)
  }

  private func changed(_ sport: Sport) {
    unsent[sport] = Date()
    revision += 1
    save()
  }

  /// Takes the server's settings of a sport, unless it changed on the watch
  /// since `sent`: that change is still to be sent
  func take(_ remote: RemoteSportSettings, for sport: Sport, sent: Date?) {
    guard unsent[sport] == sent else { return }
    unsent[sport] = nil
    settings[sport] = remote.applied(to: settings(for: sport))
    save()
  }

  private func save() {
    let stored = Dictionary(uniqueKeysWithValues: settings.map { ($0.key.rawValue, $0.value) })
    if let data = try? JSONEncoder().encode(stored) {
      defaults.set(data, forKey: key)
    }
    defaults.set(
      Dictionary(uniqueKeysWithValues: unsent.map { ($0.key.rawValue, $0.value) }),
      forKey: unsentKey)
  }
}
