import HealthKit

/// Saves what the athlete's sensors measure with the workout, in place of
/// the watch's own values: a workout must not hold both, or its distance
/// would be counted twice.
final class SensorRecorder {
  /// Marks the samples for the iPhone app, which prefers them where a value
  /// of the watch lies beside them (AppleHealthPlugin)
  static let metadataKey = "OpenAthleteSensor"

  private let healthStore: HKHealthStore
  private let builder: HKLiveWorkoutBuilder
  private let powerType: HKQuantityTypeIdentifier
  private var waiting: [HKQuantitySample] = []
  private var lastFlush = Date()
  /// What the watch does not collect at the moment
  private var taken: Set<HKQuantityTypeIdentifier> = []
  private var savedDistance: Double
  private var distanceSince: Date?

  static let types: [HKQuantityTypeIdentifier] = [
    .heartRate, .runningPower, .distanceWalkingRunning, .cyclingPower, .cyclingCadence,
  ]

  /// `savedDistance`: what the foot pod counted before a restart of the app,
  /// which the workout holds already
  init(
    healthStore: HKHealthStore, builder: HKLiveWorkoutBuilder, sport: Sport,
    savedDistance: Double = 0
  ) {
    powerType = sport.kind == .bike ? .cyclingPower : .runningPower
    self.savedDistance = savedDistance
    self.healthStore = healthStore
    self.builder = builder
  }

  func add(heartRate bpm: Double) {
    guard taken.contains(.heartRate) else { return }
    add(.heartRate, HKQuantity(unit: .count().unitDivided(by: .minute()), doubleValue: bpm))
  }

  func add(power watts: Double) {
    guard taken.contains(powerType) else { return }
    add(powerType, HKQuantity(unit: .watt(), doubleValue: watts))
  }

  func add(cyclingCadence rpm: Double) {
    guard taken.contains(.cyclingCadence) else { return }
    add(.cyclingCadence, HKQuantity(unit: .count().unitDivided(by: .minute()), doubleValue: rpm))
  }

  /// Once a second: which values come from the sensors now
  func tick(_ metrics: MetricsEngine, now: Date, isActive: Bool) {
    take(.heartRate, metrics.strapSpeaks, now)
    // Never given back, see MetricsEngine.hasSensorPower
    if metrics.hasSensorPower { take(powerType, true, now) }
    take(.cyclingCadence, metrics.bikeCadenceSpeaks, now)
    let countsDistance = metrics.footPodCountsDistance
    if !countsDistance { saveDistance(metrics.footPodDistance, now) }
    take(.distanceWalkingRunning, countsDistance, now)
    if countsDistance, distanceSince == nil { distanceSince = now }
    if now.timeIntervalSince(lastFlush) >= 10 || !isActive {
      saveDistance(metrics.footPodDistance, now)
      flush(now)
    }
    if !isActive { distanceSince = nil }
  }

  /// Before the workout is closed. `done` once all samples are in.
  func finish(_ metrics: MetricsEngine?, now: Date, done: @escaping () -> Void) {
    if let metrics { saveDistance(metrics.footPodDistance, now) }
    guard !waiting.isEmpty else { return done() }
    let samples = waiting
    waiting = []
    builder.add(samples) { _, _ in done() }
  }

  private func take(_ type: HKQuantityTypeIdentifier, _ isTaken: Bool, _ now: Date) {
    guard isTaken != taken.contains(type), let source = builder.dataSource else { return }
    let quantity = HKQuantityType(type)
    if isTaken {
      // Without the permission to save ours, the watch's are better than none
      guard healthStore.authorizationStatus(for: quantity) == .sharingAuthorized else { return }
      taken.insert(type)
      source.disableCollection(for: quantity)
    } else {
      taken.remove(type)
      source.enableCollection(
        for: quantity,
        predicate: HKQuery.predicateForSamples(
          withStart: now, end: nil, options: .strictStartDate))
    }
  }

  private func add(_ type: HKQuantityTypeIdentifier, _ quantity: HKQuantity) {
    let now = Date()
    waiting.append(
      HKQuantitySample(
        type: HKQuantityType(type), quantity: quantity, start: now, end: now,
        metadata: [Self.metadataKey: true]))
  }

  private func saveDistance(_ total: Double, _ now: Date) {
    defer { distanceSince = now }
    guard total > savedDistance else { return }
    let meters = total - savedDistance
    savedDistance = total
    guard taken.contains(.distanceWalkingRunning) else { return }
    let start = distanceSince ?? now.addingTimeInterval(-1)
    waiting.append(
      HKQuantitySample(
        type: HKQuantityType(.distanceWalkingRunning),
        quantity: HKQuantity(unit: .meter(), doubleValue: meters),
        start: min(start, now), end: now, metadata: [Self.metadataKey: true]))
  }

  private func flush(_ now: Date) {
    lastFlush = now
    guard !waiting.isEmpty else { return }
    let samples = waiting
    waiting = []
    builder.add(samples) { _, _ in }
  }
}
