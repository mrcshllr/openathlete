import Foundation

/// Everything a data field can show, read once a second. Distances in
/// meters, speeds in m/s, times in seconds, altitudes in meters, rates of
/// climb in m/h. Nil means not measured (yet).
struct MetricsSnapshot {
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
}

/// The figures of one lap
struct LapMetrics {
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
    m.powerZone = 3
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
    return m
  }
}
