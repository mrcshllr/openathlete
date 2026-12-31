import CoreLocation
import Foundation

/// A sum of Apple Health that must not fall when the app comes back during a
/// workout: whether the workout's builder still knows what came before is up to
/// the system. If it starts over, the sum so far is added, until it is back.
struct HealthSum: Codable {
  /// Below this there is nothing worth telling a new start from
  let least: Double
  private var raw = 0.0
  private var before = 0.0
  private var added = 0.0
  private var hasRestarted = false

  init(least: Double) { self.least = least }

  var total: Double { before + raw }

  mutating func restart() { hasRestarted = true }

  mutating func update(_ value: Double) {
    if hasRestarted {
      hasRestarted = false
      added = raw >= least && value < raw * 0.9 ? raw : 0
      before += added
    } else if added > 0, value - raw > added * 0.9 {
      before -= added
      added = 0
    }
    raw = value
  }
}

/// Turns the sensors' samples into the figures of the data fields. Fed by
/// the workout manager as samples arrive, read once a second by `tick`.
/// Only active time counts: a pause stops time, distance and averages.
final class MetricsEngine: Codable {
  let sport: Sport
  var profile: AthleteProfile?
  /// Seconds of the rolling NGP (3, 5 or 10 minutes)
  let rollingWindow: Int

  /// Where the automatic lap ends, for the lap's progress
  var autoLapMeters: Double?

  private(set) var snapshot = MetricsSnapshot()

  // Latest values of the sensors
  private var heartRate: Double?
  private var power: Double?
  private var cyclingCadence: Double?
  private var builderDistance = HealthSum(least: 100)
  private var calorieSum = HealthSum(least: 20)
  private var gpsDistance: Double = 0
  private var steps: Double?
  private var altitude: Double?
  private var barometer: Double?
  private var lastLocation: CLLocation?
  /// Where the GPS distance was last added up to
  private var countedLocation: TrackPoint?
  /// When Apple Health or the GPS last moved the distance, in active time
  private var distanceChangedAt: TimeInterval = 0
  private var stepsChangedAt: TimeInterval = 0
  private var speedNow: Double?
  /// What the slope makes of the speed, eased, and the NGP to show
  private var slopeFactor: Double?
  private var gradedNow: Double?
  /// Seconds the NGP has been well above or below the one shown, negative
  /// below, and whether the one shown is catching up with it
  private var gradedAway = 0
  private var gradedCatchesUp = false
  /// The NGP in the field, in whole steps (`paceStep`)
  private var gradedPaceShown: Double?

  // Seconds since the sensors last spoke: a strap that slips off or a power
  // meter that sleeps must not leave its last value standing
  private var lastTick: Date?
  private var heartRateAge: TimeInterval = 0
  private var powerAge: TimeInterval = 0
  private var cadenceAge: TimeInterval = 0
  private static let heartRateLost: TimeInterval = 30
  private static let powerLost: TimeInterval = 15

  // The athlete's own sensors, which come before the watch's while they speak
  private var strapAge = TimeInterval.infinity
  private var footPodAge = TimeInterval.infinity
  private var footPodSpeed: Double?
  private var footPodDistanceSpeed: Double?
  private var footPodCadence: Double?
  /// Once a sensor has measured the power, the watch's own no longer
  /// counts: it is computed differently, and an average of both is neither
  private(set) var hasSensorPower = false
  private var bikeCadenceAge = TimeInterval.infinity
  /// Meters the foot pod counted, for Apple Health
  private(set) var footPodDistance: Double = 0
  /// The watch's distance up to which it is part of the total
  private var countedByWatch: Double = 0
  private static let sensorLost: TimeInterval = 5

  // Per-second history, for windows over time and distance
  private struct Second {
    var activeTime: TimeInterval
    var distance: Double
    var altitude: Double?
    /// The barometer's height above the start: it has none of the
    /// corrections the absolute altitude takes from the GPS
    var barometer: Double?
    var steps: Double?
    var power: Double?
    /// The speed of this second, before any smoothing
    var speed: Double?
  }
  private var seconds: [Second] = []
  private let historyLength = 120

  // Running totals over active seconds
  private var totals = Totals()
  private var lapStart = Totals()
  private var lapStartTime: TimeInterval = 0

  private struct Totals: Codable {
    var activeTime: TimeInterval = 0
    var distance: Double = 0
    /// The active time `distance` belongs to: Apple Health adds distance in
    /// bursts some seconds apart, and an average over the time since would
    /// fall between two bursts and jump at each
    var distanceTime: TimeInterval = 0
    var ascent: Double = 0
    var descent: Double = 0
    var heartRateSum: Double = 0
    var heartRateCount: Double = 0
    var powerSum: Double = 0
    var powerCount: Double = 0
    var cadenceSum: Double = 0
    var cadenceCount: Double = 0
    var gradedSum: Double = 0
    var gradedCount: Double = 0
    var powerFourth: Double = 0
    var powerFourthCount: Double = 0
    /// Seconds spent climbing and the meters climbed in them, for the
    /// average rate of ascent
    var climbingTime: TimeInterval = 0
    var climbed: Double = 0
  }

  /// The graded speed of every second in the window of the rolling NGP
  private var gradedHistory: [Double] = []
  // Rolling window of 30 s for NP
  private var powerWindow: [Double] = []

  // Graphic fields: their history, kept small however long the recording
  private var nextTrend: TimeInterval = 0
  private var terrainStep = 10.0
  private var nextTerrain = 0.0
  private static let terrainPoints = 160
  /// Optional: a recording an older version began has none
  private var graphics: GraphicRecorder? = GraphicRecorder()

  // Set before the start, for the fields with a target
  var paceBand: TargetBand?
  var cadenceBand: TargetBand?
  var heartRateBand: TargetBand?
  var goals: RecordingGoals?

  // Ascent and descent, and whether the barometer gives them their heights
  private var climb = ClimbCounter()
  private var climbsOnBarometer = false

  init(sport: Sport, profile: AthleteProfile?, rollingMinutes: Int = 5) {
    self.sport = sport
    self.profile = profile
    rollingWindow = max(3, rollingMinutes) * 60
  }

  // MARK: - After a restart of the app

  /// The sums and what the fields have drawn. The latest values and the
  /// windows over the last seconds are left out: they are old by then.
  private enum CodingKeys: String, CodingKey {
    case sport, profile, rollingWindow, autoLapMeters, snapshot
    case builderDistance, calorieSum, gpsDistance, countedLocation, distanceChangedAt
    // The name it had first, for a recording an older version began
    case hasSensorPower = "hasFootPodPower"
    case footPodDistance, countedByWatch
    case totals, lapStart, lapStartTime
    case gradedHistory, powerWindow
    case nextTrend, terrainStep, nextTerrain, graphics
    case paceBand, cadenceBand, heartRateBand, goals
    case climb, climbsOnBarometer
  }

  /// Goes on at this active time. The seconds without the app count for time
  /// and distance, but no pulse or power is made up for them. After a
  /// `pause`, the way and the climb since then do not count either.
  func resume(activeTime: TimeInterval, afterPause pause: Bool) {
    totals.activeTime = max(totals.activeTime, activeTime)
    builderDistance.restart()
    calorieSum.restart()
    if pause {
      climb.restart()
      countedLocation = nil
    }
  }

  // MARK: - Samples

  func addHeartRate(_ bpm: Double) {
    guard !strapSpeaks else { return }
    heartRate = bpm
    heartRateAge = 0
  }

  func addPower(_ watts: Double) {
    guard !hasSensorPower else { return }
    power = watts
    powerAge = 0
  }

  func addStrapHeartRate(_ bpm: Double) {
    heartRate = bpm
    heartRateAge = 0
    strapAge = 0
  }

  /// Of the foot pod or of the bike's power meter
  func addSensorPower(_ watts: Double) {
    hasSensorPower = true
    power = watts
    powerAge = 0
  }

  /// Nil for what the athlete wants from the watch instead
  func addFootPod(pace: Double?, distance: Double?, cadence: Double?) {
    footPodSpeed = pace
    footPodDistanceSpeed = distance
    footPodCadence = cadence
    footPodAge = 0
  }

  /// Disconnected: at once, without waiting for the silence to be noticed
  func forgetStrap() { strapAge = .infinity }
  func forgetFootPod() {
    footPodAge = .infinity
    if hasSensorPower { power = nil }
  }
  func forgetBikeSensor() {
    if bikeCadenceSpeaks { cyclingCadence = nil }
    bikeCadenceAge = .infinity
    if hasSensorPower { power = nil }
  }

  var strapSpeaks: Bool { strapAge <= Self.sensorLost }
  var bikeCadenceSpeaks: Bool { bikeCadenceAge <= Self.sensorLost }
  private var footPodSpeaks: Bool { footPodAge <= Self.sensorLost }
  var footPodCountsDistance: Bool { footPodSpeaks && footPodDistanceSpeed != nil }

  func addCyclingCadence(_ rpm: Double) {
    guard !bikeCadenceSpeaks else { return }
    cyclingCadence = rpm
    cadenceAge = 0
  }

  func addSensorCyclingCadence(_ rpm: Double) {
    cyclingCadence = rpm
    cadenceAge = 0
    bikeCadenceAge = 0
  }

  func setBuilderDistance(_ meters: Double) { builderDistance.update(meters) }
  func setSteps(_ count: Double) { steps = count }
  func setCalories(_ kcal: Double) {
    calorieSum.update(kcal)
    snapshot.calories = calorieSum.total
  }
  func setStrideLength(_ meters: Double) { snapshot.strideLength = meters }
  func setGroundContactTime(_ ms: Double) { snapshot.groundContactTime = ms }
  func setVerticalOscillation(_ cm: Double) { snapshot.verticalOscillation = cm }

  /// The barometer's height above the start, for climbs and slopes
  func setBarometer(_ meters: Double) { barometer = meters }

  /// The altitude above sea level, to show and to draw. Climbs are counted
  /// on it only when the watch has no barometer.
  func setAltitude(_ meters: Double) { altitude = meters }

  /// A GPS fix good enough to keep: adds to the GPS distance while active,
  /// in stretches of 5 m. Fixes waver around the way, and adding up every
  /// one of them would make a slow way much longer.
  func addLocation(_ location: CLLocation, counting: Bool) {
    lastLocation = location
    guard counting, let from = countedLocation else {
      countedLocation = TrackPoint(location)
      return
    }
    let step = location.distance(from: from.location)
    guard step >= 5 else { return }
    countedLocation = TrackPoint(location)
    // Jumps of a bad fix are dropped rather than added
    let elapsed = location.timestamp.timeIntervalSince(from.date)
    if elapsed > 0, step / elapsed < 40 { gpsDistance += step }
  }

  // MARK: - Laps

  /// Closes the current lap at this second and starts the next one
  func newLap() {
    snapshot.lastLap = snapshot.lap
    snapshot.pastLaps.append(
      PastLap(
        number: snapshot.lapNumber, averageSpeed: snapshot.lap.averageSpeed,
        averageHeartRate: snapshot.lap.averageHeartRate))
    graphics?.newLap(
      distance: lapDistance, time: totals.activeTime - lapStart.activeTime)
    if snapshot.pastLaps.count > 5 { snapshot.pastLaps.removeFirst() }
    snapshot.lapNumber += 1
    lapStart = totals
    lapStartTime = totals.activeTime
    snapshot.lap = LapMetrics(startActiveTime: totals.activeTime)
  }

  var lapDistance: Double { totals.distance - lapStart.distance }

  // MARK: - Once a second

  func tick(now: Date, activeTime: TimeInterval, elapsedTime: TimeInterval, isActive: Bool) {
    let advanced = max(0, activeTime - totals.activeTime)
    forgetSilentSensors(now: now)
    totals.activeTime = activeTime
    // Apple Health's distance where it measures one, the GPS's otherwise
    // (skiing has none before watchOS 11); never backwards
    // After a foot pod the GPS's: Apple Health's then holds the pod's meters
    let measured =
      footPodDistance > 0
      ? gpsDistance
      : sport.kind == .ski || builderDistance.total == 0
        ? max(builderDistance.total, gpsDistance) : builderDistance.total
    if footPodCountsDistance, let speed = footPodDistanceSpeed {
      if isActive, speed > 0 {
        let meters = speed * advanced
        footPodDistance += meters
        totals.distance += meters
        distanceChangedAt = activeTime
      }
      // What the watch measured meanwhile is counted already
      countedByWatch = footPodDistance > 0 ? gpsDistance : measured
    } else if measured > countedByWatch {
      totals.distance += measured - countedByWatch
      countedByWatch = measured
      distanceChangedAt = activeTime
    }
    // Standing still, no burst comes: the averages then fall as they should
    totals.distanceTime = max(distanceChangedAt, activeTime - Self.longestBurst)

    if isActive, advanced > 0 {
      if steps != seconds.last?.steps { stepsChangedAt = activeTime }
      seconds.append(
        Second(
          activeTime: activeTime, distance: totals.distance, altitude: altitude,
          barometer: barometer, steps: steps, power: power,
          speed: measuredSpeed(now: now, activeTime: activeTime)))
      if seconds.count > historyLength { seconds.removeFirst(seconds.count - historyLength) }
      // Eased over a few seconds, as the window below changes its length
      speedNow = steadySpeed().map { speed in
        speedNow.map { $0 + 0.35 * (speed - $0) } ?? speed
      }
      updateGradedSpeed()
      accumulate(advanced)
      record(advanced)
    } else if !isActive {
      // A lift taken during a pause is no climb
      climb.restart()
    }
    publish(now: now, activeTime: activeTime, elapsedTime: elapsedTime)
  }

  private func forgetSilentSensors(now: Date) {
    let passed = max(0, now.timeIntervalSince(lastTick ?? now))
    lastTick = now
    heartRateAge += passed
    powerAge += passed
    cadenceAge += passed
    strapAge += passed
    footPodAge += passed
    bikeCadenceAge += passed
    if heartRateAge > Self.heartRateLost { heartRate = nil }
    if powerAge > Self.powerLost { power = nil }
    if cadenceAge > Self.powerLost { cyclingCadence = nil }
  }

  private func accumulate(_ dt: TimeInterval) {
    if let heartRate {
      totals.heartRateSum += heartRate * dt
      totals.heartRateCount += dt
    }
    if let power {
      totals.powerSum += power * dt
      totals.powerCount += dt
      push(&powerWindow, power)
      if powerWindow.count == 30 {
        let mean = powerWindow.reduce(0, +) / 30
        totals.powerFourth += pow(mean, 4) * dt
        totals.powerFourthCount += dt
      }
    }
    if let cadence = currentCadence(), cadence > 0 {
      totals.cadenceSum += cadence * dt
      totals.cadenceCount += dt
    }
    if let graded = gradedSpeed() {
      // A plain average, as the Suunto's: weighted to the 4th power like NP,
      // no curve gave its NGP on both flat and steep runs
      totals.gradedSum += graded * dt
      totals.gradedCount += dt
      gradedHistory.append(graded)
      if gradedHistory.count > rollingWindow {
        gradedHistory.removeFirst(gradedHistory.count - rollingWindow)
      }
    }
    if let height = barometer ?? altitude {
      if climbsOnBarometer != (barometer != nil) {
        climbsOnBarometer = barometer != nil
        climb.restart()
      }
      let change = climb.add(height)
      totals.ascent += change.ascent
      totals.descent += change.descent
    }
    if let vertical = verticalSpeed(), vertical > Self.climbing {
      totals.climbingTime += dt
      totals.climbed += vertical / 3600 * dt
    }
  }

  /// What the graphic fields draw
  private func record(_ dt: TimeInterval) {
    let point = TrendPoint(
      heartRate: heartRate, speed: currentSpeed(), gradeAdjustedSpeed: gradeAdjustedSpeed(),
      power: power3s())
    graphics = graphics ?? GraphicRecorder()
    graphics?.add(
      point, watts: power, seconds: dt, activeTime: totals.activeTime, distance: totals.distance,
      ascent: totals.ascent, lapTime: totals.activeTime - lapStart.activeTime,
      lapDistance: lapDistance)
    if totals.activeTime >= nextTrend {
      nextTrend = totals.activeTime + 5
      snapshot.trend.append(point)
      if snapshot.trend.count > 60 { snapshot.trend.removeFirst() }
    }
    if let heartRate, let scale = profile?.heartRateScale {
      if snapshot.zoneSeconds.count != scale.count {
        snapshot.zoneSeconds = Array(repeating: 0, count: scale.count)
      }
      snapshot.zoneSeconds[scale.index(heartRate)] += dt
    }
    if let altitude, totals.distance >= nextTerrain {
      snapshot.terrain.append(altitude)
      // Full: every second point goes, and the next ones come half as often
      if snapshot.terrain.count >= Self.terrainPoints {
        snapshot.terrain = snapshot.terrain.enumerated().filter { $0.offset % 2 == 0 }.map(\.element)
        terrainStep *= 2
      }
      nextTerrain = totals.distance + terrainStep
    }
  }

  private func push(_ window: inout [Double], _ value: Double) {
    window.append(value)
    if window.count > 30 { window.removeFirst() }
  }

  // MARK: - Windows

  /// The longest wait between two bursts of Apple Health's distance
  private static let longestBurst: TimeInterval = 15

  /// This second's speed: the foot pod's, else the GPS's own, measured on the satellites' signal
  /// and independent of the distance. Without a recent fix, the distance
  /// between two changes, never up to now: Apple Health's bursts would make
  /// the speed leap with each one that enters or leaves the window.
  private func measuredSpeed(now: Date, activeTime: TimeInterval) -> Double? {
    if footPodSpeaks, let footPodSpeed { return footPodSpeed }
    if let fix = lastLocation, fix.speed >= 0, fix.speedAccuracy <= 2,
      now.timeIntervalSince(fix.timestamp) <= 5
    {
      return fix.speed
    }
    return rate(of: totals.distance, at: activeTime, changedAt: distanceChangedAt) { $0.distance }
  }

  /// What a sum that grows in bursts gains a second: from one change to
  /// another at least 15 s later, and nothing once it stands still
  private func rate(
    of latest: Double, at activeTime: TimeInterval, changedAt: TimeInterval,
    _ sum: (Second) -> Double?
  ) -> Double? {
    guard activeTime - changedAt <= Self.longestBurst else { return 0 }
    guard
      let first = seconds.last(where: { changedAt - $0.activeTime >= Self.longestBurst })
        ?? seconds.first(where: { sum($0) != nil }), let before = sum(first),
      let start = seconds.first(where: { sum($0) == before }),
      changedAt - start.activeTime >= 5
    else { return nil }
    return max(0, (latest - before) / (changedAt - start.activeTime))
  }

  /// The speed now, as computed once a second
  func currentSpeed() -> Double? { speedNow }

  /// Calm at an even pace and quick when it changes: the mean
  /// of the last 10 s (5 s on a bike), and of the seconds before them, up to
  /// three times as many, for as long as these were at the same speed
  private func steadySpeed() -> Double? {
    let shortest = sport.kind == .bike ? 5 : 10
    let speeds = seconds.suffix(shortest * 3).compactMap(\.speed)
    guard speeds.count >= 3 else { return nil }
    let recent = Self.mean(speeds.suffix(shortest))
    var used = min(shortest, speeds.count)
    while used + 5 <= speeds.count {
      let before = Self.mean(speeds.dropLast(used).suffix(5))
      guard abs(before - recent) <= recent * 0.15 else { break }
      used += 5
    }
    return Self.mean(speeds.suffix(used))
  }

  private static func mean<C: Collection>(_ values: C) -> Double where C.Element == Double {
    values.isEmpty ? 0 : values.reduce(0, +) / Double(values.count)
  }

  /// The heights to compare: the barometer's where the watch gives them
  private var height: KeyPath<Second, Double?> {
    seconds.last?.barometer != nil ? \Second.barometer : \Second.altitude
  }

  /// Rate of climb in m/s: the slope of a line through all the heights of
  /// the last seconds. Two single heights would carry their noise into it.
  private func climbRate(window: Int) -> Double? {
    let height = self.height
    let points = seconds.suffix(window).compactMap { second in
      second[keyPath: height].map { (t: second.activeTime, h: $0) }
    }
    guard points.count >= 10 else { return nil }
    let meanTime = Self.mean(points.map(\.t))
    let meanHeight = Self.mean(points.map(\.h))
    let spread = points.reduce(0) { $0 + ($1.t - meanTime) * ($1.t - meanTime) }
    guard spread > 0 else { return nil }
    return points.reduce(0) { $0 + ($1.t - meanTime) * ($1.h - meanHeight) } / spread
  }

  /// Rate of climb over speed across the last 20 s
  func currentGrade() -> Double? {
    guard let climb = climbRate(window: 20) else { return nil }
    let speeds = seconds.suffix(20).compactMap(\.speed)
    let speed = Self.mean(speeds)
    guard speeds.count >= 10, speed > 0.3 else { return nil }
    return max(-0.6, min(0.6, climb / speed))
  }

  /// Effort on a slope against the flat at the same speed, every 5 % from
  /// -30 % to 30 %. Uphill it is what makes the average of five runs that of
  /// a Suunto worn alongside, downhill Strava's curve, drawn from the heart
  /// rates of 6 million runs: 0.88 at -9 %, 1 at -18 %, and no more beyond,
  /// where it has little data. The oxygen a descent takes is less, but tells
  /// nothing of braking and of footing, and an NGP by it read as a walk. The
  /// server has the same figures (`grade-adjusted-speed.ts`): change both
  /// together.
  private static let effortFactors = [
    1, 1, 1, 0.96, 0.88, 0.92, 1, 1.19, 1.39, 1.58, 1.77, 1.96, 2.16,
  ]

  /// How much more effort a slope takes than the flat at the same speed.
  /// Beyond 30 % it stays as it is there: nobody runs such slopes evenly.
  static func effortFactor(_ grade: Double) -> Double {
    let position = (max(-0.3, min(0.3, grade)) + 0.3) / 0.05
    let index = min(Int(position), effortFactors.count - 2)
    let from = effortFactors[index]
    return from + (effortFactors[index + 1] - from) * (position - Double(index))
  }

  /// The slope changes slowly under a runner, its measure wavers with every
  /// second: the factor is eased over some 10 s. The NGP to show is eased
  /// over 20 s more. Only once it has been 15 % off for 8 s the runner did
  /// change the effort, and the one shown catches up in a few seconds. A
  /// single leap, as the GPS makes them between trees, moves it but little.
  private func updateGradedSpeed() {
    if let grade = currentGrade() {
      let factor = Self.effortFactor(grade)
      slopeFactor = slopeFactor.map { $0 + 0.1 * (factor - $0) } ?? factor
    }
    guard let graded = gradedSpeed() else {
      gradedNow = nil
      gradedPaceShown = nil
      return
    }
    guard let before = gradedNow, before > 0 else {
      gradedNow = graded
      return
    }
    let off = graded / before - 1
    if abs(off) > 0.15, gradedAway == 0 || (off > 0) == (gradedAway > 0) {
      gradedAway += off > 0 ? 1 : -1
    } else if abs(off) <= 0.075 || (off > 0) != (gradedAway > 0) {
      gradedAway = 0
      gradedCatchesUp = false
    }
    if abs(gradedAway) >= 8 { gradedCatchesUp = true }
    let now = before + (gradedCatchesUp ? 0.3 : 0.05) * off * before
    gradedNow = now

    // The field keeps its figure until the pace has really left it: a last
    // digit that flickers every second cannot be read while running
    guard now > 0.3 else {
      gradedPaceShown = nil
      return
    }
    let pace = 1000 / now
    let step = Self.paceStep(pace)
    if let shown = gradedPaceShown, abs(pace - shown) < 0.8 * step { return }
    gradedPaceShown = (pace / step).rounded() * step
  }

  /// The step of the NGP shown, in s/km. The same wavering of the speed is
  /// many more seconds a km at a walk than at a run: in steps of 5 s, a hike
  /// changed the figure every other second. Never more than some 5 % off.
  static func paceStep(_ pace: Double) -> Double {
    switch pace {
    case ..<420: return 5
    case ..<600: return 15
    case ..<900: return 30
    default: return 60
    }
  }

  /// The flat speed costing the same effort as the current one on its slope,
  /// for the averages, which smooth it themselves
  private func gradedSpeed() -> Double? {
    currentSpeed().map { $0 * (slopeFactor ?? 1) }
  }

  /// The same, calm enough to read and to follow
  func gradeAdjustedSpeed() -> Double? { gradedNow }

  /// Above this many meters an hour it goes uphill: 2 % at 10 km/h
  private static let climbing = 200.0

  /// Meters an hour, over the last 30 s
  func verticalSpeed() -> Double? { climbRate(window: 30).map { $0 * 3600 } }

  /// Steps a minute from the foot pod or Apple Health's step count, or the
  /// bike's sensor
  private func currentCadence() -> Double? {
    if sport.kind == .bike { return cyclingCadence }
    if footPodSpeaks, let footPodCadence { return footPodCadence }
    guard let steps else { return nil }
    return rate(of: steps, at: totals.activeTime, changedAt: stepsChangedAt) { $0.steps }
      .map { $0 * 60 }
  }

  private func power3s() -> Double? {
    let recent = seconds.suffix(3).compactMap(\.power)
    return recent.isEmpty ? nil : recent.reduce(0, +) / Double(recent.count)
  }

  // MARK: - Snapshot

  private func publish(now: Date, activeTime: TimeInterval, elapsedTime: TimeInterval) {
    var m = snapshot
    m.clock = now
    m.activeTime = activeTime
    m.elapsedTime = elapsedTime
    m.distance = totals.distance

    let speed = currentSpeed()
    m.speed = speed
    if let speed { m.maxSpeed = max(m.maxSpeed ?? 0, speed) }
    m.averageSpeed = totals.distanceTime > 10 ? totals.distance / totals.distanceTime : nil
    m.gradeAdjustedSpeed = gradedPaceShown.map { 1000 / $0 } ?? gradeAdjustedSpeed()
    m.normalizedGradedSpeed = average(totals.gradedSum, totals.gradedCount)
    // The same calculation over the last minutes only; shown once a third
    // of the window is there
    m.rollingNormalizedGradedSpeed =
      gradedHistory.count >= rollingWindow / 3
      ? gradedHistory.reduce(0, +) / Double(gradedHistory.count) : nil

    m.heartRate = heartRate
    m.averageHeartRate = average(totals.heartRateSum, totals.heartRateCount)
    if let heartRate { m.maxHeartRate = max(m.maxHeartRate ?? 0, heartRate) }
    m.heartRateZone = heartRate.flatMap { profile?.heartRateZone($0) }
    if let heartRate, let max = profile?.heartRateMax, max > 0 {
      m.heartRatePercentMax = heartRate / max * 100
    } else {
      m.heartRatePercentMax = nil
    }

    m.power = power
    m.power3s = power3s()
    m.averagePower = average(totals.powerSum, totals.powerCount)
    m.normalizedPower =
      totals.powerFourthCount > 0 ? pow(totals.powerFourth / totals.powerFourthCount, 0.25) : nil
    if let power { m.maxPower = max(m.maxPower ?? 0, power) }
    m.powerZone = (m.power3s ?? power).flatMap { profile?.powerZone($0) }

    m.cadence = currentCadence()
    m.averageCadence = average(totals.cadenceSum, totals.cadenceCount)

    m.altitude = altitude
    m.ascent = totals.ascent
    m.descent = totals.descent
    m.grade = currentGrade()
    m.verticalSpeed = verticalSpeed()
    m.averageAscentSpeed =
      totals.climbingTime > 30 ? totals.climbed / totals.climbingTime * 3600 : nil

    m.showsPace = sport.showsPace
    m.heartRateScale = profile?.heartRateScale
    m.powerScale = profile?.powerScale
    m.lapGoal = autoLapMeters
    m.history = graphics?.history
    m.paceBand = paceBand
    m.cadenceBand = cadenceBand
    m.heartRateBand = heartRateBand
    m.goals = goals
    m.powerRecords = profile?.powerRecords

    m.lap = lapMetrics()
    snapshot = m
  }

  private func lapMetrics() -> LapMetrics {
    let time = totals.activeTime - lapStart.activeTime
    let distance = totals.distance - lapStart.distance
    let distanceTime = totals.distanceTime - lapStart.distanceTime
    let ascent = totals.ascent - lapStart.ascent
    let climbing = totals.climbingTime - lapStart.climbingTime
    let climbed = totals.climbed - lapStart.climbed
    return LapMetrics(
      startActiveTime: lapStartTime,
      time: time,
      distance: distance,
      ascent: ascent,
      descent: totals.descent - lapStart.descent,
      averageSpeed: distanceTime > 5 ? distance / distanceTime : nil,
      averageHeartRate: average(
        totals.heartRateSum - lapStart.heartRateSum,
        totals.heartRateCount - lapStart.heartRateCount),
      averagePower: average(
        totals.powerSum - lapStart.powerSum, totals.powerCount - lapStart.powerCount),
      normalizedGradedSpeed: average(
        totals.gradedSum - lapStart.gradedSum, totals.gradedCount - lapStart.gradedCount),
      averageAscentSpeed: climbing > 15 ? climbed / climbing * 3600 : nil)
  }

  private func average(_ sum: Double, _ count: Double) -> Double? {
    count > 0 ? sum / count : nil
  }

  // MARK: - Values for targets and alarms

  /// A step's target is read on a steadier value than the raw sample
  func targetValue(for kind: StepTarget.Kind) -> Double? {
    switch kind {
    case .heartRate: return heartRate
    case .power: return power3s() ?? power
    // Pace targets read the live NGP, the same figure as the NGP field: a
    // hill does not throw the athlete out of the target
    case .pace: return gradeAdjustedSpeed()
    case .speed: return currentSpeed()
    case .cadence: return currentCadence()
    }
  }

  var currentHeartRate: Double? { heartRate }
  var totalDistance: Double { totals.distance }
  var calories: Double { snapshot.calories ?? 0 }
}
