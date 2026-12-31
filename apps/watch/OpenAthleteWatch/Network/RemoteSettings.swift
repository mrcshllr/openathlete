import Foundation

/// A sport's settings as the server keeps them (watch-settings.dto.ts): the
/// pages by their fields' names, everything else as on the watch
struct RemoteSportSettings: Codable, Equatable {
  struct Page: Codable, Equatable {
    var fields: [String]
    /// Both missing from a server older than the rows
    var rows: [PageRow]?
    var styles: [FieldStyle?]?

    init(_ page: DataPage) {
      fields = page.fields.map(\.rawValue)
      rows = page.rows
      styles = page.styles
    }

    init(fields: [String]) { self.fields = fields }

    var dataPage: DataPage {
      var page = DataPage(fields.map { DataField(rawValue: $0) ?? .time })
      page.rows = rows
      page.styles = styles
      page.fitRows()
      return page
    }
  }

  var pages: [Page]
  var autoLapMeters: Double?
  /// Both missing from a server older than the routes
  var waypointLaps: Bool?
  var offRouteAlerts: Bool?
  /// Missing from a server older than the radius of a waypoint
  var waypointRadius: Double?
  /// Both missing from a server older than the climbs of a route
  var routeProfile: Bool?
  var climbAlerts: Bool?
  /// Missing from a server older than the word before steep ground
  var steepAlerts: Bool?
  /// Both missing from a server older than the weather
  var weatherPage: Bool?
  var weatherAlerts: Bool?
  var showMap: Bool
  /// Missing from a server older than the turned map
  var mapHeadingUp: Bool?
  /// Missing from a server older than the map's overlays
  var mapOverlay: String?
  /// Missing from a server older than the winter map
  var mapSeason: String?
  /// Missing from a server older than the layers one can hide
  var mapHiddenLayers: [String]?
  /// Missing from a server older than the values under the map
  var mapFields: [String]?
  /// Missing from a server older than the values of the interval page
  var intervalFields: [String]?
  var intervalAlerts: Bool
  var ngpWindow: Int
  var colouredValues: Bool
  var alarms: AlarmSettings
  /// Both missing until a range is set
  var cadenceLow: Double?
  var cadenceHigh: Double?

  init(_ settings: SportSettings) {
    pages = settings.pages.map { Page($0) }
    autoLapMeters = settings.autoLapMeters
    waypointLaps = settings.hasWaypointLaps
    offRouteAlerts = settings.hasOffRouteAlerts
    waypointRadius = settings.waypointReach
    routeProfile = settings.showsRouteProfile
    climbAlerts = settings.hasClimbAlerts
    steepAlerts = settings.hasSteepAlerts
    weatherPage = settings.showsWeather
    weatherAlerts = settings.hasWeatherAlerts
    showMap = settings.showMap
    mapHeadingUp = settings.turnsMap
    // One only a newer watch app knows goes back as it came
    mapOverlay = settings.mapOverlay ?? MapOverlay.none.rawValue
    mapSeason = settings.mapSeason ?? MapSeason.summer.rawValue
    mapHiddenLayers = settings.mapHiddenLayers ?? []
    mapFields = settings.mapValues.map(\.rawValue)
    intervalFields = settings.intervalValues.map(\.rawValue)
    intervalAlerts = settings.intervalAlerts
    ngpWindow = settings.ngpMinutes
    colouredValues = settings.colouredValues ?? false
    alarms = settings.alarms
    cadenceLow = settings.cadenceLow
    cadenceHigh = settings.cadenceHigh
  }

  /// The server wants the automatic lap named also when it is off (null)
  func encode(to encoder: Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(pages, forKey: .pages)
    try container.encode(autoLapMeters, forKey: .autoLapMeters)
    try container.encode(waypointLaps, forKey: .waypointLaps)
    try container.encode(offRouteAlerts, forKey: .offRouteAlerts)
    try container.encode(waypointRadius, forKey: .waypointRadius)
    try container.encode(routeProfile, forKey: .routeProfile)
    try container.encode(climbAlerts, forKey: .climbAlerts)
    try container.encode(steepAlerts, forKey: .steepAlerts)
    try container.encode(weatherPage, forKey: .weatherPage)
    try container.encode(weatherAlerts, forKey: .weatherAlerts)
    try container.encode(showMap, forKey: .showMap)
    try container.encode(mapHeadingUp, forKey: .mapHeadingUp)
    try container.encode(mapOverlay, forKey: .mapOverlay)
    try container.encode(mapSeason, forKey: .mapSeason)
    try container.encode(mapHiddenLayers, forKey: .mapHiddenLayers)
    try container.encode(mapFields, forKey: .mapFields)
    try container.encode(intervalFields, forKey: .intervalFields)
    try container.encode(intervalAlerts, forKey: .intervalAlerts)
    try container.encode(ngpWindow, forKey: .ngpWindow)
    try container.encode(colouredValues, forKey: .colouredValues)
    try container.encode(alarms, forKey: .alarms)
    try container.encodeIfPresent(cadenceLow, forKey: .cadenceLow)
    try container.encodeIfPresent(cadenceHigh, forKey: .cadenceHigh)
  }

  /// These settings on the watch. The pages keep their ids, by which an open
  /// page editor finds its page; a field only a newer watch app knows shows
  /// the time
  func applied(to current: SportSettings) -> SportSettings {
    var value = current
    let received = pages.prefix(SportSettings.maxPages).enumerated().map { index, page -> DataPage in
      var new = page.dataPage
      if index < current.pages.count { new.id = current.pages[index].id }
      return new
    }
    if !received.isEmpty { value.pages = received }
    value.autoLapMeters = autoLapMeters
    if let waypointLaps { value.waypointLaps = waypointLaps }
    if let offRouteAlerts { value.offRouteAlerts = offRouteAlerts }
    if let waypointRadius { value.waypointRadius = waypointRadius }
    if let routeProfile { value.routeProfile = routeProfile }
    if let climbAlerts { value.climbAlerts = climbAlerts }
    if let steepAlerts { value.steepAlerts = steepAlerts }
    if let weatherPage { value.weatherPage = weatherPage }
    if let weatherAlerts { value.weatherAlerts = weatherAlerts }
    value.showMap = showMap
    if let mapHeadingUp { value.mapHeadingUp = mapHeadingUp }
    if let mapOverlay { value.mapOverlay = mapOverlay }
    if let mapSeason { value.mapSeason = mapSeason }
    if let mapHiddenLayers { value.mapHiddenLayers = mapHiddenLayers }
    if let mapFields, !mapFields.isEmpty { value.mapFields = mapFields }
    if let intervalFields, !intervalFields.isEmpty { value.intervalFields = intervalFields }
    value.intervalAlerts = intervalAlerts
    value.ngpWindow = ngpWindow
    value.colouredValues = colouredValues
    value.alarms = alarms
    if let cadenceLow { value.cadenceLow = cadenceLow }
    if let cadenceHigh { value.cadenceHigh = cadenceHigh }
    return value
  }
}

/// GET /watch/settings, and the answer to each PUT
struct RemoteSettingsEntry: Decodable {
  var sport: String
  var settings: RemoteSportSettings
}

struct RemoteSettingsList: Decodable { var sports: [RemoteSettingsEntry] }

struct RemoteSettingsUpload: Encodable {
  var settings: RemoteSportSettings
  /// When they changed, which may be hours before the watch has network
  var changedAt: String

  init(_ settings: SportSettings, changedAt: Date) {
    self.settings = RemoteSportSettings(settings)
    let format = ISO8601DateFormatter()
    format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    self.changedAt = format.string(from: changedAt)
  }
}

/// Data pages saved under a name in the OpenAthlete app, for any sport
struct PagePreset: Codable, Equatable, Identifiable {
  var watchPresetId: Int
  var name: String
  var pages: [RemoteSportSettings.Page]
  var id: Int { watchPresetId }

  /// New pages at each use: a preset put in twice must not share their ids.
  /// A field only a newer watch app knows shows the time.
  var dataPages: [DataPage] { pages.prefix(SportSettings.maxPages).map(\.dataPage) }
}

/// GET /watch/presets
struct PagePresetList: Decodable { var presets: [PagePreset] }
