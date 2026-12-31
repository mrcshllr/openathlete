import Foundation

/// Everything a data field can show, read once a second. Distances in
/// meters, speeds in m/s, times in seconds, altitudes in meters, rates of
/// climb in m/h. Nil means not measured (yet).
struct MetricsSnapshot: Codable {
  var clock = Date()

  // Time
  var activeTime: TimeInterval = 0
  var elapsedTime: TimeInterval = 0

  // Distance and speed
  var distance: Double = 0
  var speed: Double?
  var averageSpeed: Double?
  var maxSpeed: Double?
  /// Grade-adjusted speed now (Minetti)
  var gradeAdjustedSpeed: Double?
  /// Normalized graded speed of the whole recording
  var normalizedGradedSpeed: Double?
  /// Normalized graded speed of the last minutes (the sport's window)
  var rollingNormalizedGradedSpeed: Double?

  // Heart rate
  var heartRate: Double?
  var averageHeartRate: Double?
  var maxHeartRate: Double?
  var heartRateZone: Int?
  var heartRatePercentMax: Double?

  // Power
  var power: Double?
  var power3s: Double?
  var averagePower: Double?
  var normalizedPower: Double?
  var maxPower: Double?
  var powerZone: Int?

  // Cadence and running form
  var cadence: Double?
  var averageCadence: Double?
  var strideLength: Double?
  var groundContactTime: Double?
  var verticalOscillation: Double?

  // Altitude
  var altitude: Double?
  var ascent: Double = 0
  var descent: Double = 0
  var grade: Double?
  var verticalSpeed: Double?
  var averageAscentSpeed: Double?

  // Energy
  var calories: Double?

  // Laps
  var lapNumber: Int = 1
  var lap = LapMetrics()
  var lastLap: LapMetrics?

  /// What is left of the route; nil without one
  var route: RouteStatus?

  /// How steep the ground is; nil without heights there or without a position
  var slope: TerrainSlope?

  /// Nil without a forecast for here
  var weather: WeatherStatus?
  /// From the watch's own barometer
  var pressure: PressureTrend?

  // Graphic fields
  /// Pace (min/km) rather than speed (km/h), as the sport reads it
  var showsPace = true
  var heartRateScale: ZoneScale?
  var powerScale: ZoneScale?
  /// The last 5 minutes, a point every 5 s of active time
  var trend: [TrendPoint] = []
  /// Active seconds in each heart rate zone, from zone 1
  var zoneSeconds: [TimeInterval] = []
  /// Heights along the way so far, evenly spaced
  var terrain: [Double] = []
  /// The laps before the current one, the latest last
  var pastLaps: [PastLap] = []
  /// Where the automatic lap ends, meters
  var lapGoal: Double?
  /// Optional, like all below: a recording an older version began has none
  var history: GraphicHistory?
  /// Speeds to stay within, m/s; a step's own target comes first
  var paceBand: TargetBand?
  var cadenceBand: TargetBand?
  var heartRateBand: TargetBand?
  var goals: RecordingGoals?
  /// The athlete's records over GraphicHistory.powerSpans, watts
  var powerRecords: [Double?]?
}

struct TrendPoint: Codable {
  var heartRate: Double?
  var speed: Double?
  var gradeAdjustedSpeed: Double?
  var power: Double?
}

struct PastLap: Codable {
  var number: Int
  var averageSpeed: Double?
  var averageHeartRate: Double?
}

/// The borders between an athlete's zones
struct ZoneScale: Codable {
  /// Where zones 2, 3, … begin, ascending
  var limits: [Double]

  init?(_ limits: [Double]) {
    guard limits.count > 1 else { return nil }
    self.limits = limits
  }

  var count: Int { limits.count + 1 }

  /// 0-based zone of a value
  func index(_ value: Double) -> Int { limits.lastIndex { value >= $0 }.map { $0 + 1 } ?? 0 }

  /// The outer zones have no end of their own: drawn as wide as their neighbour
  func bounds(_ zone: Int) -> (low: Double, high: Double) {
    let last = limits.count - 1
    if zone <= 0 { return (limits[0] - (limits[1] - limits[0]), limits[0]) }
    if zone > last { return (limits[last], limits[last] + limits[last] - limits[last - 1]) }
    return (limits[zone - 1], limits[zone])
  }

  /// Where a value stands on a scale of equally wide zones, 0...1
  func position(_ value: Double) -> Double {
    let zone = index(value)
    let (low, high) = bounds(zone)
    let within = high > low ? min(1, max(0, (value - low) / (high - low))) : 0.5
    return (Double(zone) + within) / Double(count)
  }
}

/// The figures of one lap
struct LapMetrics: Codable {
  var startActiveTime: TimeInterval = 0
  var time: TimeInterval = 0
  var distance: Double = 0
  var ascent: Double = 0
  var descent: Double = 0
  var averageSpeed: Double?
  var averageHeartRate: Double?
  var averagePower: Double?
  var normalizedGradedSpeed: Double?
  var averageAscentSpeed: Double?
}

extension MetricsSnapshot {
  /// Plausible figures for the preview of the options menu
  static func preview(for sport: Sport) -> MetricsSnapshot {
    var m = preview
    m.showsPace = sport.showsPace
    return m
  }

  static var preview: MetricsSnapshot {
    var m = MetricsSnapshot()
    m.activeTime = 2735
    m.elapsedTime = 2801
    m.distance = 8420
    m.speed = 3.45
    m.averageSpeed = 3.08
    m.maxSpeed = 5.1
    m.gradeAdjustedSpeed = 3.62
    m.normalizedGradedSpeed = 3.31
    m.rollingNormalizedGradedSpeed = 3.48
    m.heartRate = 152
    m.averageHeartRate = 146
    m.maxHeartRate = 171
    m.heartRateZone = 3
    m.heartRatePercentMax = 82
    m.power = 286
    m.power3s = 281
    m.averagePower = 268
    m.normalizedPower = 279
    m.maxPower = 412
    m.powerZone = 4
    m.cadence = 172
    m.averageCadence = 168
    m.strideLength = 1.21
    m.groundContactTime = 246
    m.verticalOscillation = 8.4
    m.altitude = 812
    m.ascent = 342
    m.descent = 298
    m.grade = 0.06
    m.verticalSpeed = 640
    m.averageAscentSpeed = 590
    m.calories = 612
    m.lapNumber = 9
    m.lap = LapMetrics(
      startActiveTime: 2450, time: 285, distance: 905, ascent: 22, descent: 4,
      averageSpeed: 3.18, averageHeartRate: 151, averagePower: 274,
      normalizedGradedSpeed: 3.36, averageAscentSpeed: 610)
    m.lastLap = LapMetrics(
      startActiveTime: 2140, time: 310, distance: 1000, ascent: 35, descent: 12,
      averageSpeed: 3.23, averageHeartRate: 149, averagePower: 271,
      normalizedGradedSpeed: 3.41, averageAscentSpeed: 575)
    m.heartRateScale = ZoneScale([120, 137, 155, 168])
    m.powerScale = ZoneScale([180, 230, 275, 320, 365, 450])
    m.trend = (0..<60).map { i in
      let t = Double(i - 59)
      return TrendPoint(
        heartRate: 152 + 7 * sin(t / 8) + t * 0.12, speed: 3.45 + 0.25 * sin(t / 6),
        gradeAdjustedSpeed: 3.62 + 0.2 * sin(t / 9), power: 286 + 22 * sin(t / 5))
    }
    m.zoneSeconds = [210, 894, 1284, 312, 35]
    m.terrain = (0...80).map { i in
      let x = Double(i) / 80
      return 640 + 70 * sin(x * 7.5) + 25 * sin(x * 15) + x * 110
    }
    m.pastLaps = [324, 318, 309, 331, 310].enumerated().map { index, seconds in
      PastLap(
        number: index + 4, averageSpeed: 1000 / seconds,
        averageHeartRate: [141, 146, 150, 139, 157][index])
    }
    m.lapGoal = 1000
    m.route = RouteStatus(
      waypoint: RouteTarget(name: "Hütte", distance: 2350, ascent: 184, descent: 36, time: 1080),
      end: RouteTarget(name: "Ziel", distance: 9700, ascent: 412, descent: 655, time: 3890),
      progress: 4300,
      climb: RouteClimbStatus(
        index: 0, count: 2, top: "Hütte", ahead: 0, distance: 1900, ascent: 176, grade: 9,
        time: 940, start: 3100, end: 6200),
      overview: RouteOverview(
        total: 14_000, ascent: 754,
        line: (0...60).map { i -> Double in
          let x = Double(i) / 60
          let waves: Double = 110 * sin(x * 9) * (1 - x * 0.4) + 50 * sin(x * 21)
          return 720 + 250 * x + waves
        },
        marks: [
          .init(name: "Alm", distance: 3100), .init(name: "Hütte", distance: 6650),
          .init(name: "Gipfel", distance: 10_200),
        ]))
    m.slope = TerrainSlope(here: 22, steepest: 34)
    m.paceBand = TargetBand(low: 1000 / 300, high: 1000 / 285)
    m.heartRateBand = TargetBand(low: 140, high: 155)
    m.cadenceBand = TargetBand(low: 170, high: 180)
    m.goals = RecordingGoals(distance: 12_000, time: 4500, ascent: 800)
    m.powerRecords = [498, 352, 296, 276]
    m.history = .preview
    m.weather = .preview(at: m.clock)
    return m
  }
}

extension WeatherStatus {
  /// Snow in an hour, and on the last third of the route
  static func preview(at date: Date) -> WeatherStatus {
    let quarter = (date.timeIntervalSince1970 / 900).rounded(.up) * 900
    func day(_ seconds: Double) -> Date { Date(timeIntervalSince1970: quarter + seconds) }
    func hour(_ temperature: Double, gusts: Double) -> WeatherHour {
      WeatherHour(
        time: quarter, precipitation: 1.4, snowfall: 1, code: 73, temperature: temperature,
        feelsLike: temperature - 7, wind: 28, windDirection: 64, gusts: gusts, freezingLevel: 860)
    }
    var weather = WeatherStatus(asOf: date, age: .current)
    weather.now = hour(-3, gusts: 45)
    weather.hours = [hour(-3, gusts: 45)]
    weather.quarters = [0, 0, 0, 0, 0.2, 0.4, 0.6, 0.7].enumerated().map { index, amount in
      WeatherStep(
        time: quarter + Double(index) * 900, precipitation: amount, snowfall: amount * 0.7,
        code: amount > 0 ? 73 : 3)
    }
    weather.falling = Falling(kind: .snow, from: day(3600), until: nil, isNow: false)
    weather.stops = [
      Stop(
        name: "Hütte", distance: 6650, altitude: 930, arrival: day(720),
        weather: hour(-4, gusts: 45)),
      Stop(
        name: "Gipfel", distance: 10_200, altitude: 1010, arrival: day(3900),
        weather: hour(-8, gusts: 65)),
    ]
    weather.zones = [Zone(start: 8800, end: 14_000, kind: .snow)]
    weather.course = 19
    return weather
  }
}

extension GraphicHistory {
  static var preview: GraphicHistory {
    func points(_ count: Int) -> [TrendPoint] {
      (0..<count).map { i -> TrendPoint in
        let x = Double(i) / Double(count - 1)
        let dip: Double = 14 * exp(-pow((x - 0.62) / 0.07, 2))
        let heartRate: Double = 112 + 40 * x + 9 * sin(x * 13) * (1 - x) - dip
        let speed: Double = 3.5 + 0.2 * sin(x * 12) - 0.05 * x
        return TrendPoint(
          heartRate: heartRate, speed: speed, gradeAdjustedSpeed: speed + 0.17,
          power: 281 + 24 * sin((x - 1) * 14))
      }
    }
    var history = GraphicHistory()
    history.minute = points(60)
    history.hour = points(240)
    history.whole = points(120)
    history.kilometers = [334, 329, 319, 313, 331, 322, 336, 316]
    history.kilometerCount = 8
    history.climbRates = [420, 510, 640, 700, 660, 590, 610, 720, 680, 640]
    history.bestPower = [412, 341, 301, 268]
    history.lastLapDistance = 882
    return history
  }
}
