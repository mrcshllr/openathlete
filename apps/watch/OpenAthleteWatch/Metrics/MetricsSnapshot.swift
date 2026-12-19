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
