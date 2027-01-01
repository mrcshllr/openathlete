import CoreLocation
import CoreMotion
import Foundation
import HealthKit
import Observation
import WatchKit

/// The figures shown at the end of a recording
struct WorkoutSummary {
  var name: String
  var sport: Sport
  var activeTime: TimeInterval
  var distance: Double
  var ascent: Double
  var averageHeartRate: Double?
  var normalizedGradedSpeed: Double?
  var averageSpeed: Double?
  /// The planned session's steps and the share of it on target
  var stepResults: [StepResult] = []
  var executionScore: Double?
}

/// Records a workout: Apple Health's session and builder for pulse, energy,
/// distance and power, the GPS for the route, the barometer for altitude.
/// The workout is saved to Apple Health with its route, and sent to
/// OpenAthlete from there (Outbox). Should that fail, the iPhone app imports
/// it from Apple Health.
@Observable
final class WorkoutManager: NSObject {
  static let shared = WorkoutManager()

  enum State: Equatable {
    case idle, starting, running, paused, ending, saved
    case failed(String)
  }

  private(set) var state: State = .idle
  private(set) var sport: Sport = .running
  private(set) var snapshot = MetricsSnapshot()
  private(set) var interval: IntervalStatus?
  /// Counts up every 10 s, for the pages that are not shown (see `pageValues`)
  private(set) var restingTurn = 0
  /// The map's line, already projected (WebMercator)
  private(set) var route: [CGPoint] = []
  /// Where the map is centred: also from a fix too coarse for the route
  private(set) var position: CGPoint?
  /// Where the athlete is heading, in degrees
  var course: Double? { direction.degrees }
  private var direction = MapHeading()
  private(set) var gpsAccuracy: Double?
  private(set) var summary: WorkoutSummary?
  private(set) var settings = SportSettings.defaults(for: .running)
  private(set) var hasSession = false
  /// The step just finished, shown for 5 s over the pages
  private(set) var stepSummary: StepResult?
  /// The route to follow, as the map draws it
  private(set) var mapRoute: MapRoute?
  /// Its heights and climbs, as the profile pages draw them
  private(set) var routeProfile: RouteProfile?
  /// A waypoint reached, a climb begun or done, or the route left, shown for
  /// 5 s over the pages
  private(set) var routeNotice: RouteNotice?
  /// A sensor lost or back, shown for 5 s over the pages
  private(set) var sensorNotice: SensorNotice?
  /// 3, 2, 1 before a timed step ends
  private(set) var countdown: Int?

  /// Recordings that ended with a crash or with the watch, the newest first
  private(set) var interrupted: [StoredRecording] = []
  private(set) var isRecovering = false

  var isRecording: Bool {
    switch state {
    case .starting, .running, .paused, .ending: return true
    default: return false
    }
  }

  var gpsReady: Bool { (gpsAccuracy ?? .infinity) <= 20 }

  @ObservationIgnored private let healthStore = HKHealthStore()
  @ObservationIgnored private var session: HKWorkoutSession?
  @ObservationIgnored private var builder: HKLiveWorkoutBuilder?
  @ObservationIgnored private var routeBuilder: HKWorkoutRouteBuilder?
  @ObservationIgnored private let locationManager = CLLocationManager()
  @ObservationIgnored private let altimeter = CMAltimeter()
  @ObservationIgnored private var metrics: MetricsEngine?
  @ObservationIgnored private var runner: IntervalRunner?
  @ObservationIgnored private var follower: RouteFollower?
  @ObservationIgnored private var recorder: SensorRecorder?
  /// The sensors reported as missing, whose return is worth a notice
  @ObservationIgnored private var missingSensors: Set<UUID> = []
  @ObservationIgnored private var timer: Timer?
  @ObservationIgnored private var startDate: Date?
  @ObservationIgnored private var lapStartDate: Date?
  @ObservationIgnored private var plannedName: String?
  @ObservationIgnored private var discarding = false
  @ObservationIgnored private var hasOpenEnd = false

  // What survives a crash
  @ObservationIgnored private var file: RecordingFile?
  @ObservationIgnored private var clock = ActiveClock(start: .distantPast)
  @ObservationIgnored private var laps: [DateInterval] = []
  @ObservationIgnored private var isRestored = false
  @ObservationIgnored private var ticksUntilSave = 0
  /// The wrist is down and the display dimmed
  @ObservationIgnored private var isDimmed = false
  @ObservationIgnored private var ticksUntilShown = 0
  @ObservationIgnored private var ticksUntilRested = 0
  /// The step as of this second; `interval` can be up to 5 s behind it
  @ObservationIgnored private var currentInterval: IntervalStatus?
  private static let dimmedSeconds = 5
  private static let restingSeconds = 10
  @ObservationIgnored private var recovery: Task<Void, Never>?
  @ObservationIgnored var prepared: Prepared?

  // Altitude: the barometer's height, set at its level by the watch's
  // absolute altitude, or by the GPS's where the watch has none
  @ObservationIgnored private var absoluteAltitude = false
  @ObservationIgnored private var barometer = Barometer()
  @ObservationIgnored private var relativeAltitude: Double?
  @ObservationIgnored private var altitudeLevel = AltitudeLevel()
  @ObservationIgnored private var currentAltitude: Double?

  // Alarms
  @ObservationIgnored private var outOfRangeSince: Date?
  @ObservationIgnored private var lastAlarm: Date?
  @ObservationIgnored private var lastRoutePoint: CLLocation?
  @ObservationIgnored private var lastPosition: CLLocation?
  /// How steep the ground was at the last position, and when
  @ObservationIgnored private var slope: (value: TerrainSlope, at: Date)?
  @ObservationIgnored private var isMeasuringSlope = false

  // Weather
  @ObservationIgnored private var weather: WeatherStatus?
  @ObservationIgnored private var weatherStops: [WeatherStop] = []
  @ObservationIgnored private var weatherWatch = WeatherWatch()
  @ObservationIgnored private var pressure = PressureTrend()
  @ObservationIgnored private var ticksUntilWeather = 0
  private static let weatherSeconds = 10

  override init() {
    super.init()
    locationManager.delegate = self
  }

  // MARK: - Permissions

  func requestAuthorization() async {
    #if DEBUG
      // The dialogs outlive the app and would cover the next test's pictures
      if Self.isUnderTest { return }
    #endif
    guard HKHealthStore.isHealthDataAvailable() else { return }
    var identifiers: [HKQuantityTypeIdentifier] = [
      .heartRate, .activeEnergyBurned, .distanceWalkingRunning, .distanceCycling, .stepCount,
      .runningPower, .runningSpeed, .runningStrideLength, .runningGroundContactTime,
      .runningVerticalOscillation, .cyclingPower, .cyclingCadence, .cyclingSpeed,
    ]
    if #available(watchOS 11.0, *) {
      identifiers.append(.distanceCrossCountrySkiing)
    }
    var read: Set<HKObjectType> = [HKObjectType.workoutType(), HKSeriesType.workoutRoute()]
    for identifier in identifiers { read.insert(HKQuantityType(identifier)) }
    var share: Set<HKSampleType> = [HKObjectType.workoutType(), HKSeriesType.workoutRoute()]
    // Only with sensors of the athlete's own is there anything else to save
    if !SensorManager.shared.sensors.isEmpty {
      for identifier in SensorRecorder.types { share.insert(HKQuantityType(identifier)) }
    }
    try? await healthStore.requestAuthorization(toShare: share, read: read)
    if locationManager.authorizationStatus == .notDetermined {
      locationManager.requestWhenInUseAuthorization()
    }
  }

  // MARK: - Before the start

  /// Finds the satellites while the athlete looks at the start screen
  func warmUp() {
    guard !isRecording else { return }
    locationManager.desiredAccuracy = kCLLocationAccuracyBest
    locationManager.startUpdatingLocation()
  }

  func coolDown() {
    guard !isRecording else { return }
    locationManager.stopUpdatingLocation()
    gpsAccuracy = nil
  }

  // MARK: - Recording

  func start(sport: Sport, planned: PlannedSession?, route plannedRoute: WatchRoute? = nil) {
    guard !isRecording, !isRecovering else { return }
    let start = Date()
    let setup = RecordingSetup(
      start: start, sport: sport, settings: SettingsStore.shared.settings(for: sport),
      profile: AthleteProfile(today: Account.shared.today, sport: sport), session: planned,
      route: plannedRoute)
    prepare(setup)

    do {
      let builder = try openSession(sport)
      let file = RecordingStore.shared.begin(setup)
      self.file = file
      state = .starting
      session?.startActivity(with: start)
      builder.beginCollection(withStart: start) { [weak self] success, error in
        guard !success else { return }
        DispatchQueue.main.async { self?.fail(error, of: file) }
      }
      runner?.begin(activeTime: 0, distance: 0, calories: 0)
      run()
      play(.start)
    } catch {
      fail(error, of: file)
    }
  }

  /// Everything a recording begins with, before the first sample
  private func prepare(_ setup: RecordingSetup) {
    sport = setup.sport
    settings = setup.settings
    let metrics = MetricsEngine(
      sport: sport, profile: setup.profile, rollingMinutes: settings.ngpMinutes)
    self.metrics = metrics
    follow(setup.route)
    metrics.autoLapMeters = lapsAtWaypoints ? nil : settings.autoLapMeters
    metrics.paceBand = settings.paceBand
    metrics.heartRateBand = settings.heartRateBand
    metrics.cadenceBand = settings.cadenceBand(for: setup.sport)
    metrics.goals = setup.session.map {
      RecordingGoals(distance: $0.goalDistance, time: $0.goalDuration, ascent: $0.goalAscent)
    }
    if metrics.goals?.isEmpty != false, let overview = follower?.status().overview {
      metrics.goals = RecordingGoals(distance: overview.total, ascent: overview.ascent)
    }
    runner = setup.session.map { IntervalRunner(session: $0, profile: setup.profile) }
    hasSession = runner?.steps.isEmpty == false
    plannedName = setup.session?.name
    startDate = setup.start
    lapStartDate = setup.start
    clock = ActiveClock(start: setup.start)
    laps = []
    isRestored = false
    file = nil
    route = []
    position = nil
    direction = MapHeading()
    lastPosition = nil
    slope = nil
    summary = nil
    interval = nil
    currentInterval = nil
    snapshot = MetricsSnapshot()
    discarding = false
    outOfRangeSince = nil
    lastAlarm = nil
    lastRoutePoint = nil
    stepSummary = nil
    routeNotice = nil
    sensorNotice = nil
    countdown = nil
    barometer = Barometer()
    relativeAltitude = nil
    altitudeLevel = AltitudeLevel()
    currentAltitude = nil
    weather = nil
    weatherWatch = WeatherWatch()
    pressure = PressureTrend()
    ticksUntilWeather = 0
  }

  private func openSession(_ sport: Sport) throws -> HKLiveWorkoutBuilder {
    let configuration = HKWorkoutConfiguration()
    configuration.activityType = sport.activityType
    configuration.locationType = .outdoor
    return attach(try HKWorkoutSession(healthStore: healthStore, configuration: configuration))
  }

  /// A session, new or found again, with what it measures. The one found
  /// again has lost its data source and delegates.
  @discardableResult
  private func attach(_ session: HKWorkoutSession) -> HKLiveWorkoutBuilder {
    let builder = session.associatedWorkoutBuilder()
    let source = HKLiveWorkoutDataSource(
      healthStore: healthStore, workoutConfiguration: session.workoutConfiguration)
    // The cadence needs the steps, which not every workout collects by itself
    if sport.kind != .bike {
      source.enableCollection(for: HKQuantityType(.stepCount), predicate: nil)
    }
    builder.dataSource = source
    session.delegate = self
    builder.delegate = self
    self.session = session
    self.builder = builder
    if routeBuilder == nil {
      routeBuilder = HKWorkoutRouteBuilder(healthStore: healthStore, device: nil)
    }
    return builder
  }

  private func run() {
    hasOpenEnd = true
    startSensors()
    startTimer()
    save()
    ActionButton.offerLap()
  }

  /// Active seconds: Apple Health's, until it has lost the pauses
  private func activeTime(at date: Date) -> TimeInterval {
    guard !isRestored, let builder else { return clock.activeTime(at: date) }
    return builder.elapsedTime(at: date)
  }

  /// Writes down how far the recording has come
  private func save() {
    ticksUntilSave = 10
    guard let file, let metrics, let lapStartDate, state != .ending else { return }
    file.save(
      RecordingState(
        savedAt: Date(), clock: clock, lapStart: lapStartDate, laps: laps, metrics: metrics,
        runner: runner?.state, follower: follower?.state, barometer: barometer,
        altitudeLevel: altitudeLevel, pressure: pressure, weatherWatch: weatherWatch))
  }

  func pause() { session?.pause() }
  func resume() { session?.resume() }

  func end() {
    guard isRecording else { return }
    save()
    state = .ending
    session?.end()
  }

  /// Ends without saving anything
  func discard() {
    discarding = true
    end()
  }

  /// The lap button: the next step of a planned session, else a new lap
  func lap() {
    guard state == .running, let metrics else { return }
    if let runner, !runner.finished {
      let event = runner.advance(activeTime: activeTime(at: Date()), metrics: metrics)
      closeLap()
      showStepSummary(runner.lastResult)
      play(event == .finished ? .success : .notification)
    } else {
      closeLap()
      play(.notification)
    }
  }

  /// The steps of the planned session, repeats unrolled
  var plannedSteps: [RunStep] { runner?.steps ?? [] }

  var canStepBack: Bool { runner?.canGoBack == true }

  /// Takes the last change of steps back
  func stepBack() {
    guard state == .running, let runner, let metrics else { return }
    changedStep(runner.back(activeTime: activeTime(at: Date()), metrics: metrics))
  }

  func jump(to step: Int) {
    guard state == .running, let runner, let metrics else { return }
    changedStep(
      runner.jump(to: step, activeTime: activeTime(at: Date()), metrics: metrics))
  }

  private func changedStep(_ changed: Bool) {
    guard changed, let metrics else { return }
    closeLap()
    countdown = nil
    stepSummary = nil
    outOfRangeSince = nil
    interval = runner?.status(activeTime: activeTime(at: Date()), metrics: metrics)
    currentInterval = interval
    play(.notification)
  }

  /// Back to the start screen after the summary
  func reset() {
    guard !isRecording else { return }
    state = .idle
    summary = nil
    interval = nil
    hasSession = false
  }

  // MARK: - Route

  private func follow(_ planned: WatchRoute?) {
    let valid = planned.flatMap { $0.isValid ? $0 : nil }
    follower = valid.map { RouteFollower(route: $0, kind: sport.kind) }
    follower?.radius = settings.waypointReach
    mapRoute = valid.map(MapRoute.init)
    routeProfile = valid.map(RouteProfile.init)
    weatherStops = follower?.weatherStops(WeatherStore.maxStops) ?? []
    lookForSteepGround()
  }

  /// Beside the whole route, before it is walked: the word has to come ahead
  /// of the ground. Where the watch has no heights it says so, as its silence
  /// would else be taken for harmless ground.
  private func lookForSteepGround() {
    guard settings.hasSteepAlerts, let follower else { return }
    let profile = follower.route.profile
    let map = VectorMapStore.shared.map
    Task { @MainActor [weak self] in
      let places = profile.latlng.map {
        WebMercator.world(CLLocationCoordinate2D(latitude: $0[0], longitude: $0[1]))
      }
      let steepest =
        await map?.steepest(around: places, reach: SteepGround.reach)
        ?? Array(repeating: nil, count: places.count)
      // Another route by now, or none
      guard let self, self.follower === follower else { return }
      let ground = SteepGround(distance: profile.distance, steepest: steepest)
      follower.steepStretches = ground.stretches
      if ground.unknown > 0 { self.show(.steepUnknown(metres: ground.unknown)) }
    }
  }

  /// The route's waypoints make the laps, in place of the distance
  private var lapsAtWaypoints: Bool {
    settings.hasWaypointLaps && follower?.route.waypoints.contains { $0.lap } == true
  }

  private func followRoute(to location: CLLocation) {
    guard let follower else { return }
    let events = follower.update(
      location.coordinate, accuracy: location.horizontalAccuracy,
      activeTime: activeTime(at: location.timestamp))
    // Where a waypoint is the top of a climb, its word stays: it has the lap
    let arrives = events.contains { event in
      if case .waypoint = event { return true }
      return event == .finished
    }
    for event in events {
      switch event {
      case .climb, .climbed:
        if !arrives { handle(event, follower, course: location.course) }
      default: handle(event, follower, course: location.course)
      }
    }
    showProgress()
  }

  private func showProgress() {
    guard let follower else { return }
    mapRoute?.progress = follower.index(before: follower.progress)
    mapRoute?.nextWaypoint = follower.nextWaypoint
  }

  private func handle(_ event: RouteEvent, _ follower: RouteFollower, course: Double) {
    let status = follower.status()
    // The steps of a planned session make its laps: a waypoint within one is
    // only told
    let inSession = runner.map { !$0.finished } ?? false
    switch event {
    case .waypoint(let index):
      let waypoint = follower.route.waypoints[index]
      let makesLap = waypoint.lap && settings.hasWaypointLaps && !inSession
      if makesLap { closeLap() }
      show(
        .waypoint(
          name: waypoint.name, lap: makesLap ? metrics?.snapshot.lastLap : nil,
          next: status.waypoint))
      play(.notification)
    case .finished:
      // Not a second one where the last waypoint is the end
      if lapsAtWaypoints, !inSession, lapStartDate.map({ -$0.timeIntervalSinceNow > 1 }) == true {
        closeLap()
      }
      show(.finished)
      play(.success)
    case .left:
      guard settings.hasOffRouteAlerts, let off = status.offRoute else { return }
      show(.left(off, course: course >= 0 ? course : nil))
      play(.failure)
    case .back:
      guard settings.hasOffRouteAlerts else { return }
      if case .left = routeNotice?.kind { routeNotice = nil }
      play(.success)
    case .climb(let index):
      guard settings.hasClimbAlerts, let climb = follower.climb(index) else { return }
      show(.climb(climb))
      play(.notification)
    case .climbed:
      // The next one by now, if the route has another
      guard settings.hasClimbAlerts else { return }
      show(.climbed(next: status.climb))
      play(.success)
    case .steep(let index):
      let stretch = follower.steepStretches[index]
      show(.steep(stretch, ahead: max(0, stretch.start - follower.progress)))
      play(.notification)
    }
  }

  private func show(_ kind: RouteNotice.Kind, for seconds: TimeInterval = 5) {
    let notice = RouteNotice(kind: kind)
    routeNotice = notice
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
      if self?.routeNotice?.id == notice.id { self?.routeNotice = nil }
    }
  }

  func dismissRouteNotice() { routeNotice = nil }

  // MARK: - Sensors

  private func startSensors() {
    connectSensors()
    locationManager.activityType = sport.kind == .bike ? .otherNavigation : .fitness
    // Still a position each second, which pace and speed need: the system
    // may only find it with less effort
    locationManager.desiredAccuracy =
      settings.hasEnduranceGps ? kCLLocationAccuracyNearestTenMeters : kCLLocationAccuracyBest
    locationManager.distanceFilter = kCLDistanceFilterNone
    locationManager.startUpdatingLocation()
    TileStore.shared.spare(mobileData: !settings.loadsMapOnMobileData)

    let hasBarometer = CMAltimeter.isRelativeAltitudeAvailable()
    absoluteAltitude = CMAltimeter.isAbsoluteAltitudeAvailable()
    if absoluteAltitude {
      altimeter.startAbsoluteAltitudeUpdates(to: .main) { [weak self] data, _ in
        guard let self, let data else { return }
        if let relative = self.relativeAltitude {
          self.altitudeLevel.compare(absolute: data.altitude, barometer: relative)
        } else if !hasBarometer {
          self.altitudeChanged(data.altitude)
        }
      }
    }
    if hasBarometer {
      altimeter.startRelativeAltitudeUpdates(to: .main) { [weak self] data, _ in
        guard let self, let data else { return }
        let relative = self.barometer.height(
          relative: data.relativeAltitude.doubleValue, pressure: data.pressure.doubleValue)
        self.relativeAltitude = relative
        self.metrics?.setBarometer(relative)
        if let altitude = self.altitudeLevel.altitude(barometer: relative) {
          self.altitudeChanged(altitude)
          self.pressure.add(
            pressure: data.pressure.doubleValue * 10, altitude: altitude,
            temperature: self.weather?.now?.temperature ?? 10, at: Date())
        }
      }
    }
  }

  /// The sensors this sport uses, for as long as the recording runs
  private func connectSensors() {
    let manager = SensorManager.shared
    let sensors = manager.sensors(for: sport)
    guard !sensors.isEmpty, let builder else { return }
    recorder = SensorRecorder(
      healthStore: healthStore, builder: builder, sport: sport,
      savedDistance: metrics?.footPodDistance ?? 0)
    missingSensors = Set(sensors.map(\.id)).subtracting(manager.connected)
    let uses = sensors.first { $0.kind != .heartRate }?.uses ?? []

    manager.onHeartRate = { [weak self] bpm in
      guard let self else { return }
      self.metrics?.addStrapHeartRate(bpm)
      if self.state == .running { self.recorder?.add(heartRate: bpm) }
    }
    manager.onPower = { [weak self] watts in
      guard let self, uses.contains(.power) else { return }
      self.metrics?.addSensorPower(watts)
      if self.state == .running { self.recorder?.add(power: watts) }
    }
    manager.onFootPod = { [weak self] speed, cadence in
      self?.metrics?.addFootPod(
        pace: uses.contains(.pace) ? speed : nil,
        distance: uses.contains(.distance) ? speed : nil,
        cadence: uses.contains(.cadence) ? cadence : nil)
    }
    manager.onCadence = { [weak self] rpm in
      guard let self, uses.contains(.cadence) else { return }
      self.metrics?.addSensorCyclingCadence(rpm)
      if self.state == .running { self.recorder?.add(cyclingCadence: rpm) }
    }
    manager.onConnection = { [weak self] sensor, isConnected in
      self?.changed(sensor, isConnected: isConnected)
    }
    manager.hold(sensors, for: "recording")
    manager.beginLog(sensors)
  }

  private func disconnectSensors() {
    let manager = SensorManager.shared
    manager.endLog()
    manager.onHeartRate = nil
    manager.onPower = nil
    manager.onFootPod = nil
    manager.onCadence = nil
    manager.onConnection = nil
    manager.release("recording")
  }

  private func changed(_ sensor: Sensor, isConnected: Bool) {
    if isConnected {
      if missingSensors.remove(sensor.id) != nil { show(sensor, isConnected: true) }
      return
    }
    switch sensor.kind {
    case .heartRate: metrics?.forgetStrap()
    case .footPod: metrics?.forgetFootPod()
    case .bike: metrics?.forgetBikeSensor()
    }
    // Back within 3 s, it was not worth a word
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
      guard let self, self.isRecording,
        !SensorManager.shared.connected.contains(sensor.id),
        self.missingSensors.insert(sensor.id).inserted
      else { return }
      self.show(sensor, isConnected: false)
    }
  }

  private func show(_ sensor: Sensor, isConnected: Bool) {
    let notice = SensorNotice(sensor: sensor, isConnected: isConnected)
    sensorNotice = notice
    play(isConnected ? .success : .failure)
    DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
      if self?.sensorNotice?.id == notice.id { self?.sensorNotice = nil }
    }
  }

  func dismissSensorNotice() { sensorNotice = nil }

  private func stopSensors() {
    disconnectSensors()
    TileStore.shared.spareNothing()
    locationManager.stopUpdatingLocation()
    altimeter.stopAbsoluteAltitudeUpdates()
    altimeter.stopRelativeAltitudeUpdates()
    timer?.invalidate()
    timer = nil
  }

  private func altitudeChanged(_ altitude: Double) {
    currentAltitude = altitude
    metrics?.setAltitude(altitude)
  }

  private func handle(_ location: CLLocation) {
    guard location.horizontalAccuracy > 0 else { return }
    gpsAccuracy = location.horizontalAccuracy
    if location.horizontalAccuracy <= 100,
      lastPosition.map({ location.distance(from: $0) >= 3 }) ?? true
    {
      lastPosition = location
      position = WebMercator.world(location.coordinate)
    }
    askForWeather(at: location)
    guard location.horizontalAccuracy <= 30 else { return }
    measureSlope(at: location)
    // Set only when it changes: each change draws the map
    var direction = _direction
    direction.update(course: location.course, speed: location.speed)
    if direction.degrees != _direction.degrees { self.direction = direction } else { _direction = direction }

    // The first fix can be an old one, from where the watch was before
    guard location.timestamp >= startDate ?? .distantPast else { return }

    if !absoluteAltitude, let relative = relativeAltitude,
      location.verticalAccuracy > 0, location.verticalAccuracy < 15
    {
      altitudeLevel.compare(absolute: location.altitude, barometer: relative)
    }
    // Paused, the position still moves on: the way walked meanwhile must not
    // be added as one straight line at the resume
    metrics?.addLocation(location, counting: state == .running)
    guard state == .running else { return }
    followRoute(to: location)

    // The route keeps the barometer's altitude, steadier than the GPS's:
    // OpenAthlete then counts the climb from it
    let stored =
      currentAltitude.map {
        CLLocation(
          coordinate: location.coordinate, altitude: $0,
          horizontalAccuracy: location.horizontalAccuracy, verticalAccuracy: 2,
          course: location.course, speed: location.speed, timestamp: location.timestamp)
      } ?? location
    routeBuilder?.insertRouteData([stored]) { _, _ in }
    file?.append(TrackPoint(stored))
    draw(location)
  }

  /// How steep the ground is there, when a page shows it. The map answers
  /// beside the main thread; until then the next place waits.
  private func measureSlope(at location: CLLocation) {
    guard settings.showsTerrainSlope, let map = VectorMapStore.shared.map else {
      slope = nil
      return
    }
    guard !isMeasuringSlope else { return }
    isMeasuringSlope = true
    Task { @MainActor [weak self] in
      let found = await map.slope(at: WebMercator.world(location.coordinate))
      self?.slope = found.map { ($0, location.timestamp) }
      self?.isMeasuringSlope = false
    }
  }

  /// Nothing once the position is old: the ground has changed since
  private var currentSlope: TerrainSlope? {
    slope.flatMap { Date().timeIntervalSince($0.at) < 60 ? $0.value : nil }
  }

  // MARK: - Weather

  /// Already at the start screen, where there still is a network. A coarse
  /// position will do.
  private func askForWeather(at location: CLLocation) {
    guard !isRecording || settings.usesWeather, location.horizontalAccuracy <= 3000 else { return }
    let ahead = follower.map { follower in
      weatherStops.filter { $0.distance > follower.progress }
    }
    WeatherStore.shared.refreshIfNeeded(
      at: .init(coordinate: location.coordinate, altitude: currentAltitude ?? location.altitude),
      stops: isRecording ? ahead ?? [] : [])
  }

  /// Anew every 10 s: the figures change by the minute at most
  private func followWeather(at now: Date) {
    ticksUntilWeather -= 1
    guard ticksUntilWeather <= 0 else { return }
    ticksUntilWeather = Self.weatherSeconds
    guard settings.usesWeather else {
      weather = nil
      return
    }
    let place = lastPosition.map {
      WeatherStore.Place(coordinate: $0.coordinate, altitude: $0.altitude)
    }
    weather = WeatherStore.shared.usable(at: place).map { stored in
      // Until it is asked for again, it may hold the places of another route
      let isOfRoute = stored.stops.allSatisfy(weatherStops.contains)
      return WeatherStatus(
        stored.forecast, stops: isOfRoute ? stored.stops : [], at: now, altitude: currentAltitude,
        course: course,
        progress: follower?.progress, routeEnd: weatherStops.last?.distance
      ) { [follower] metres in follower?.time(to: metres).map { now + $0 } }
    }
    guard state == .running, settings.hasWeatherAlerts, let weather else { return }
    let arrival = weatherStops.last.flatMap { follower?.time(to: $0.distance) }.map { now + $0 }
    guard let notice = weatherWatch.notice(weather, arrival: arrival, at: now) else { return }
    show(.weather(notice), for: 10)
    if case .storm = notice { play(.failure) } else { play(.notification) }
  }

  private func draw(_ location: CLLocation) {
    // The map's line: a point every 10 m is plenty for a watch
    if let last = lastRoutePoint, location.distance(from: last) < 10 { return }
    lastRoutePoint = location
    route.append(WebMercator.world(location.coordinate))
  }

  // MARK: - Once a second

  private func startTimer() {
    timer?.invalidate()
    let timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
    RunLoop.main.add(timer, forMode: .common)
    self.timer = timer
  }

  private func tick() {
    guard let metrics else { return }
    let now = Date()
    let activeTime = self.activeTime(at: now)
    let elapsed = now.timeIntervalSince(startDate ?? now)
    metrics.tick(
      now: now, activeTime: activeTime, elapsedTime: elapsed, isActive: state == .running)
    recorder?.tick(metrics, now: now, isActive: state == .running)

    if state == .running {
      if let runner, !runner.finished {
        switch runner.tick(activeTime: activeTime, metrics: metrics) {
        case .countdown(let seconds):
          countdown = seconds
          if settings.intervalAlerts { play(.click) }
        case .advanced:
          closeLap()
          showStepSummary(runner.lastResult)
          play(.notification)
        case .finished:
          closeLap()
          showStepSummary(runner.lastResult)
          play(.success)
        case .none:
          if countdown != nil { countdown = nil }
        }
      } else if !lapsAtWaypoints, let every = settings.autoLapMeters, every > 0,
        metrics.lapDistance >= every
      {
        // Steps make the laps of a planned session; the auto lap the others
        closeLap()
        play(.notification)
      }
      checkAlarms(metrics)
    }
    followWeather(at: now)
    show(currentSnapshot(metrics), runner?.status(activeTime: activeTime, metrics: metrics))
    ticksUntilSave -= 1
    if ticksUntilSave <= 0 { save() }
  }

  private func currentSnapshot(_ metrics: MetricsEngine) -> MetricsSnapshot {
    var current = metrics.snapshot
    current.route = follower?.status()
    current.slope = currentSlope
    current.weather = weather
    // As it is now, not as of up to 10 s ago: the arrow turns with the map
    current.weather?.course = course
    current.pressure = pressure
    return current
  }

  /// The values for the pages. Each change draws the page that is shown, so
  /// with the wrist down they change every 5 s only, and at once with a new
  /// lap or step
  private func show(_ current: MetricsSnapshot, _ status: IntervalStatus?) {
    let isNewPart =
      current.lapNumber != snapshot.lapNumber || status?.index != currentInterval?.index
      || status?.finished != currentInterval?.finished
    currentInterval = status
    ticksUntilShown -= 1
    if !isDimmed || ticksUntilShown <= 0 || isNewPart {
      ticksUntilShown = Self.dimmedSeconds
      snapshot = current
      interval = status
    }
    ticksUntilRested -= 1
    if ticksUntilRested <= 0 {
      ticksUntilRested = Self.restingSeconds
      restingTurn &+= 1
    }
  }

  /// Told by the pages when the display dims with the wrist down, and when
  /// it is raised again
  func dim(_ dimmed: Bool) {
    guard dimmed != isDimmed else { return }
    isDimmed = dimmed
    // Raised: the values of this second, not those of up to 5 s ago
    if !dimmed, isRecording, let metrics {
      snapshot = currentSnapshot(metrics)
      interval = currentInterval
    }
  }

  /// What a page of the recording shows
  struct PageValues {
    var snapshot: MetricsSnapshot
    var interval: IntervalStatus?
    var gpsReady: Bool
  }

  /// All pages exist at once, and each change of a value draws every page
  /// that has read it. So only the page that is shown follows the values;
  /// the others get them as they are and are drawn again every 10 s, which
  /// is what a page shows for a moment while a swipe brings it in.
  func pageValues(shown: Bool) -> PageValues {
    if shown { return PageValues(snapshot: snapshot, interval: interval, gpsReady: gpsReady) }
    _ = restingTurn
    // The stored values themselves: reading them does not follow them
    return PageValues(
      snapshot: _snapshot, interval: _interval, gpsReady: (_gpsAccuracy ?? .infinity) <= 20)
  }

  /// The track and the position for the map, as `pageValues`
  struct TrackValues {
    var route: [CGPoint]
    var position: CGPoint?
    var mapRoute: MapRoute?
    var course: Double?
  }

  func trackValues(shown: Bool) -> TrackValues {
    if shown { 
      return TrackValues(route: route, position: position, mapRoute: mapRoute, course: course)
    }
    _ = restingTurn
    return TrackValues(
      route: _route, position: _position, mapRoute: _mapRoute, course: _direction.degrees)
  }

  /// Chosen on the large map, for this recording and the sport's next ones
  func turnMap(_ turns: Bool) {
    settings.mapHeadingUp = turns
    SettingsStore.shared.update(sport) { $0.mapHeadingUp = turns }
  }

  /// As `turnMap`
  func setUpMap(_ setup: MapSetup) {
    settings.mapSetup = setup
    SettingsStore.shared.update(sport) { $0.mapSetup = setup }
  }

  /// The step's figures for 5 s over whatever page is shown
  private func showStepSummary(_ result: StepResult?) {
    countdown = nil
    guard let result, result.step.target != nil || result.duration > 0 else { return }
    stepSummary = result
    let id = result.id
    DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
      if self?.stepSummary?.id == id { self?.stepSummary = nil }
    }
  }

  func dismissStepSummary() { stepSummary = nil }

  private func closeLap(at now: Date = Date()) {
    guard let builder, let start = lapStartDate else { return }
    if now.timeIntervalSince(start) >= 1 {
      let lap = DateInterval(start: start, end: now)
      laps.append(lap)
      builder.addWorkoutEvents([HKWorkoutEvent(type: .lap, dateInterval: lap, metadata: nil)]) {
        _, _ in
      }
    }
    lapStartDate = now
    metrics?.newLap()
    // After the caller has changed the step as well
    ticksUntilSave = 0
  }

  /// A vibration when a value stays out of its range for 8 s, every 20 s
  /// at most: the step's target, or the sport's own alarms
  private func checkAlarms(_ metrics: MetricsEngine) {
    var status: TargetStatus?
    if let interval = currentInterval, !interval.finished, interval.target != nil {
      status = settings.intervalAlerts ? interval.status : nil
    } else {
      let alarms = settings.alarms
      if alarms.heartRateEnabled, let hr = metrics.currentHeartRate {
        if hr < alarms.heartRateLow { status = .below }
        if hr > alarms.heartRateHigh { status = .above }
      }
      if status == nil, alarms.paceEnabled, let speed = metrics.targetValue(for: .speed),
        speed > 0.5
      {
        if speed < 1000 / alarms.paceSlowest { status = .below }
        if speed > 1000 / alarms.paceFastest { status = .above }
      }
    }
    guard let status, status != .inRange else {
      outOfRangeSince = nil
      return
    }
    let now = Date()
    let since = outOfRangeSince ?? now
    outOfRangeSince = since
    if now.timeIntervalSince(since) >= 8,
      now.timeIntervalSince(lastAlarm ?? .distantPast) >= 20
    {
      lastAlarm = now
      play(status == .below ? .directionUp : .directionDown)
    }
  }

  // MARK: - The end

  private func finish(at date: Date) {
    // The end can be told twice: by the session, and after a recovery
    guard hasOpenEnd else { return }
    hasOpenEnd = false
    stopSensors()
    guard let builder else {
      state = .idle
      return
    }
    let recorder = self.recorder
    self.recorder = nil
    let routeBuilder = self.routeBuilder
    self.routeBuilder = nil
    if discarding {
      builder.discardWorkout()
      routeBuilder?.discard()
      file?.delete()
      file = nil
      state = .idle
      return
    }
    closeLap(at: date)
    Task { @MainActor in
      if let recorder {
        await withCheckedContinuation { done in
          recorder.finish(self.metrics, now: date) { done.resume() }
        }
      }
      if self.isRestored { await self.addMissingEvents(to: builder) }
      await self.complete(builder, routeBuilder, at: date)
    }
  }

  /// Closes the workout in Apple Health. Until it is there, the recording
  /// stays on the watch.
  @MainActor
  private func complete(
    _ builder: HKWorkoutBuilder, _ routeBuilder: HKWorkoutRouteBuilder?, at date: Date
  ) async {
    let start = startDate ?? date
    let sport = self.sport
    let name = plannedName ?? sport.recordingName(at: start)
    let final = metrics?.snapshot ?? snapshot
    runner?.end(activeTime: final.activeTime)
    let results = runner?.results ?? []
    // Apple Health has no trail run, ski tour or gravel ride: the server
    // gets them from here after the import (Account.applyCorrections)
    try? await builder.addMetadata([
      HKMetadataKeyIndoorWorkout: false,
      HKMetadataKeyElevationAscended: HKQuantity(unit: .meter(), doubleValue: final.ascent),
      HKMetadataKeyElevationDescended: HKQuantity(unit: .meter(), doubleValue: final.descent),
      "OpenAthleteSport": sport.serverSport,
      "OpenAthleteName": name,
    ])
    do {
      try? await builder.endCollection(at: date)
      var workout = try await builder.finishWorkout()
      // Nothing and no error: saved, but the watch is locked
      if workout == nil { workout = await savedWorkout(from: start) }
      guard let workout else {
        fail(nil, of: file)
        return
      }
      await saved(workout, routeBuilder)
      summary = WorkoutSummary(
        name: name, sport: sport, activeTime: final.activeTime, distance: final.distance,
        ascent: final.ascent, averageHeartRate: final.averageHeartRate,
        normalizedGradedSpeed: final.normalizedGradedSpeed, averageSpeed: final.averageSpeed,
        stepResults: results, executionScore: StepResult.score(results))
      state = .saved
      play(.stop)
      Task { await Account.shared.applyCorrections() }
    } catch {
      fail(error, of: file)
    }
  }

  @MainActor
  private func saved(_ workout: HKWorkout, _ routeBuilder: HKWorkoutRouteBuilder?) async {
    _ = try? await routeBuilder?.finishRoute(with: workout, metadata: nil)
    let name = plannedName ?? sport.recordingName(at: workout.startDate)
    Outbox.shared.add(
      OutgoingWorkout(
        id: workout.uuid, start: workout.startDate, sport: sport.serverSport, name: name))
    // For the iPhone's import, should it be the first
    Account.shared.queueCorrection(start: workout.startDate, sport: sport, name: name)
    file?.delete()
    file = nil
    Task { await Outbox.shared.send() }
  }

  /// This app's workout that began at a moment, if Apple Health has it
  private func savedWorkout(from start: Date) async -> HKWorkout? {
    let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
      HKQuery.predicateForObjects(from: HKSource.default()),
      HKQuery.predicateForSamples(
        withStart: start.addingTimeInterval(-1), end: start.addingTimeInterval(1),
        options: .strictStartDate),
    ])
    return await withCheckedContinuation { done in
      healthStore.execute(
        HKSampleQuery(
          sampleType: HKObjectType.workoutType(), predicate: predicate, limit: 1,
          sortDescriptors: nil
        ) { _, samples, _ in done.resume(returning: samples?.first as? HKWorkout) })
    }
  }

  /// Whatever was recorded stays on the watch: the start screen offers it
  private func fail(_ error: Error?, of failed: RecordingFile?) {
    // Of a recording that is over already
    guard failed === file else { return }
    if isRecording, state != .ending { save() }
    stopSensors()
    hasOpenEnd = false
    recorder = nil
    if let session, session.state != .ended { session.end() }
    session = nil
    builder = nil
    routeBuilder = nil
    file = nil
    state = .failed(error?.localizedDescription ?? "Aufzeichnung fehlgeschlagen")
    findInterrupted()
  }

  // MARK: - After a crash or a restart

  /// Finds a workout that is still running, or what is left of one that is
  /// not. Several can ask at once: the system, the start of the app and the
  /// Action button.
  @MainActor
  func recover() async {
    if let recovery { return await recovery.value }
    guard !isRecording else { return }
    isRecovering = true
    let task = Task { @MainActor in await self.restore() }
    recovery = task
    await task.value
    recovery = nil
    isRecovering = false
  }

  @MainActor
  private func restore() async {
    guard let session = await runningSession() else {
      findInterrupted()
      return
    }
    let start = session.startDate ?? Date()
    let configured = session.workoutConfiguration.activityType
    if let stored = RecordingStore.shared.recordings().first(where: {
      abs($0.setup.start.timeIntervalSince(start)) < 5
    }) {
      prepare(stored.setup)
      attach(session)
      take(stored)
    } else {
      let sport = Sport.allCases.first { $0.activityType == configured } ?? .running
      let setup = RecordingSetup(
        start: start, sport: sport, settings: SettingsStore.shared.settings(for: sport),
        profile: AthleteProfile(today: Account.shared.today, sport: sport), session: nil,
        route: nil)
      prepare(setup)
      attach(session)
      isRestored = true
      file = RecordingStore.shared.begin(setup)
    }

    let now = Date()
    switch session.state {
    case .ended, .stopped:
      state = .ending
      hasOpenEnd = true
      if session.state == .stopped { session.end() }
      finish(at: session.endDate ?? now)
      return
    case .paused:
      clock.pause(at: now)
      state = .paused
    default:
      clock.resume(at: now)
      state = .running
    }
    metrics?.resume(activeTime: clock.activeTime(at: now), afterPause: state == .paused)
    run()
    play(.start)
    findInterrupted()
  }

  /// Nil also when the system does not answer: the app must not wait for it
  @MainActor
  private func runningSession() async -> HKWorkoutSession? {
    await withCheckedContinuation { done in
      var isWaiting = true
      let answer = { (session: HKWorkoutSession?) in
        DispatchQueue.main.async {
          guard isWaiting else { return }
          isWaiting = false
          done.resume(returning: session)
        }
      }
      healthStore.recoverActiveWorkoutSession { session, _ in answer(session) }
      DispatchQueue.main.asyncAfter(deadline: .now() + 10) { answer(nil) }
    }
  }

  /// Goes on from what was written down. After `prepare`, with the route's
  /// builder in place.
  private func take(_ stored: StoredRecording) {
    file = stored.file
    isRestored = true
    clock = stored.clock
    if let state = stored.state {
      metrics = state.metrics
      if let steps = state.runner { runner?.restore(steps) }
      if let way = state.follower { follower?.restore(way) }
      lapStartDate = state.lapStart
      laps = state.laps
      barometer = state.barometer
      altitudeLevel = state.altitudeLevel
      pressure = state.pressure ?? pressure
      weatherWatch = state.weatherWatch ?? weatherWatch
    }
    barometer.restart()

    // A new builder for the route: what the old one held is lost
    let locations = stored.track.map(\.location)
    for start in stride(from: 0, to: locations.count, by: 500) {
      routeBuilder?.insertRouteData(
        Array(locations[start..<min(start + 500, locations.count)])) { _, _ in }
    }
    for location in locations { draw(location) }
    lastPosition = locations.last
    position = locations.last.map { WebMercator.world($0.coordinate) }
    // Recorded after the figures were last written down
    let savedAt = stored.state?.savedAt ?? .distantPast
    for location in locations where location.timestamp > savedAt {
      metrics?.addLocation(location, counting: true)
      _ = follower?.update(
        location.coordinate, accuracy: location.horizontalAccuracy,
        activeTime: clock.activeTime(at: location.timestamp))
    }
    showProgress()
    snapshot = metrics?.snapshot ?? snapshot
    interval = metrics.flatMap {
      runner?.status(activeTime: clock.activeTime(at: stored.end), metrics: $0)
    }
    currentInterval = interval
  }

  /// The pauses and laps from before the crash, should the workout have lost
  /// them: its duration depends on the pauses
  @MainActor
  private func addMissingEvents(to builder: HKWorkoutBuilder) async {
    func moment(_ type: HKWorkoutEventType, _ date: Date) -> HKWorkoutEvent {
      HKWorkoutEvent(
        type: type, dateInterval: DateInterval(start: date, duration: 0), metadata: nil)
    }
    var events = laps.map { HKWorkoutEvent(type: .lap, dateInterval: $0, metadata: nil) }
    for pause in clock.pauses {
      events.append(moment(.pause, pause.start))
      if let end = pause.end { events.append(moment(.resume, end)) }
    }
    let known = builder.workoutEvents
    let missing = events.filter { event in
      !known.contains {
        $0.type == event.type
          && abs($0.dateInterval.start.timeIntervalSince(event.dateInterval.start)) < 1
      }
    }
    if !missing.isEmpty { try? await builder.addWorkoutEvents(missing) }
  }

  // MARK: - Recordings nobody ended

  private func findInterrupted() {
    guard !RecordingStore.shared.isEmpty else {
      interrupted = []
      return
    }
    interrupted = RecordingStore.shared.recordings().filter { recording in
      if isRecording, startDate.map({ abs($0.timeIntervalSince(recording.setup.start)) < 1 }) == true { return false }
      // A few seconds are not worth a question
      if recording.activeTime < 10 {
        recording.file.delete()
        return false
      }
      return true
    }
  }

  /// Records on in a new session, as the old one ended with the watch. The
  /// time between the two is a pause.
  func goOn(with stored: StoredRecording) {
    guard !isRecording, !isRecovering else { return }
    prepare(stored.setup)
    do {
      let builder = try openSession(stored.setup.sport)
      take(stored)
      let now = Date()
      clock.pause(at: stored.end)
      clock.resume(at: now)
      metrics?.resume(activeTime: clock.activeTime(at: now), afterPause: true)
      interrupted.removeAll { $0.id == stored.id }
      state = .starting
      let file = self.file
      session?.startActivity(with: stored.setup.start)
      builder.beginCollection(withStart: stored.setup.start) { [weak self] success, error in
        guard !success else { return }
        DispatchQueue.main.async { self?.fail(error, of: file) }
      }
      run()
      play(.start)
    } catch {
      fail(error, of: file)
    }
  }

  /// Saves it as far as it came
  @MainActor
  func keep(_ stored: StoredRecording) async {
    guard !isRecording, !isRecovering else { return }
    prepare(stored.setup)
    let routeBuilder = HKWorkoutRouteBuilder(healthStore: healthStore, device: nil)
    self.routeBuilder = routeBuilder
    take(stored)
    self.routeBuilder = nil
    state = .ending
    interrupted.removeAll { $0.id == stored.id }
    // It can be in Apple Health already, and only its route be missing
    if let workout = await savedWorkout(from: stored.setup.start) {
      await saved(workout, routeBuilder)
      state = .idle
      return
    }
    let configuration = HKWorkoutConfiguration()
    configuration.activityType = sport.activityType
    configuration.locationType = .outdoor
    let builder = HKWorkoutBuilder(
      healthStore: healthStore, configuration: configuration, device: .local())
    do {
      try await builder.beginCollection(at: stored.setup.start)
    } catch {
      fail(error, of: file)
      return
    }
    if let lapStartDate, stored.end.timeIntervalSince(lapStartDate) >= 1 {
      laps.append(DateInterval(start: lapStartDate, end: stored.end))
    }
    await addMissingEvents(to: builder)
    await complete(builder, routeBuilder, at: stored.end)
  }

  func forget(_ stored: StoredRecording) {
    stored.file.delete()
    interrupted.removeAll { $0.id == stored.id }
  }

  // MARK: - Action button

  /// What the start screen shows, which is what the button then starts
  struct Prepared {
    var sport: Sport
    var session: PlannedSession?
    var routeId: Int?
    /// Once the app has gone to the background
    var validUntil = Date.distantFuture
  }

  /// The first press starts, every further one is the lap button. The press
  /// can be what starts the app, also after a crash during a workout.
  @MainActor
  func pressActionButton(sport: Sport?) async {
    if !RecordingStore.shared.isEmpty || sport == nil { await recover() }
    if isRecording {
      lap()
    } else if sport != nil, let shown = prepared, shown.validUntil > Date() {
      start(
        sport: shown.sport, planned: shown.session,
        route: shown.routeId.flatMap(RouteStore.shared.route))
    } else if let sport {
      start(sport: sport, planned: nil)
    }
  }

  private func play(_ type: WKHapticType) {
    WKInterfaceDevice.current().play(type)
  }
}

#if DEBUG
  extension WorkoutManager {
    private static func demoPage(
      _ fields: [DataField], rows: [(Int, PageRow.Height)], styles: [FieldStyle?]? = nil
    ) -> DataPage {
      var page = DataPage(fields)
      page.rows = rows.map { PageRow(count: $0.0, height: $0.1) }
      page.styles = styles
      return page
    }

    /// The UI tests' recording: fixed figures and a line on the map, without
    /// Apple Health, the GPS or their permission dialogs
    static let isDemo = ProcessInfo.processInfo.arguments.contains("-demoRecording")
    /// Any of the UI tests' views, without a recording too
    static let isUnderTest = ProcessInfo.processInfo.arguments.contains { $0.hasPrefix("-demo") }

    /// Metres above sea level along the demo route: level to the first
    /// waypoint, up to the second ever steeper, down, and up to the third
    private static func demoAltitude(_ metres: Double) -> Double {
      let legs: [(to: Double, grade: Double)] = [
        (500, 0.01), (1100, 0.06), (1700, 0.12), (2200, 0.18), (2600, 0.24), (3200, -0.08),
        (4100, 0.11), (5000, -0.05),
      ]
      var altitude = 1000.0
      var from = 0.0
      for leg in legs {
        altitude += (min(metres, leg.to) - from) * leg.grade
        if metres <= leg.to { break }
        from = leg.to
      }
      return altitude
    }

    /// On through the first waypoint and onto the first climb, with three
    /// waypoints ahead, one of them on the climb
    private func startDemoRoute() {
      let samples = 0..<200
      let altitude = samples.map { Self.demoAltitude(Double($0) * 25) }
      var ascent: [Double] = [0]
      var descent: [Double] = [0]
      for index in 1..<altitude.count {
        let step: Double = altitude[index] - altitude[index - 1]
        ascent.append(ascent[index - 1] + max(0, step))
        descent.append(descent[index - 1] + max(0, -step))
      }
      let planned = WatchRoute(
        routeId: 1, name: "Demo",
        waypoints: [
          RouteWaypoint(name: "Eibsee", distance: 500, lap: true),
          RouteWaypoint(name: "Törlbach", distance: 1500, lap: true),
          RouteWaypoint(name: "Hochthörle", distance: 2600, lap: true),
          RouteWaypoint(name: "Gamsalm", distance: 4100, lap: true),
        ],
        updatedAt: "",
        profile: .init(
          distance: samples.map { Double($0) * 25 }, altitude: altitude,
          latlng: samples.map {
            [47.4210 + Double($0) * 0.0002, 10.9850 + Double($0) * 0.0001]
          }),
        track: .init(
          ascent: ascent, descent: descent, seconds: samples.map { Double($0) * 12 }))
      let follower = RouteFollower(route: planned, kind: .run)
      for (index, latlng) in planned.profile.latlng.prefix(31).enumerated() {
        _ = follower.update(
          CLLocationCoordinate2D(latitude: latlng[0], longitude: latlng[1]), accuracy: 5,
          activeTime: Double(index) * 12)
      }
      mapRoute = MapRoute(planned)
      mapRoute?.progress = follower.index(before: follower.progress)
      mapRoute?.nextWaypoint = follower.nextWaypoint
      routeProfile = RouteProfile(planned)
      snapshot.route = follower.status()
      settings.mapValues = [.waypointDistance, .waypointAscent, .waypointArrival, .endArrival]
      settings.pages[0] = DataPage([
        .waypointDistance, .waypointTime, .waypointAscent, .waypointArrival, .endDistance,
        .endTime, .endAscent, .endArrival,
      ])
      if ProcessInfo.processInfo.arguments.contains("-demoOffRoute") {
        routeNotice = RouteNotice(kind: .left(.init(distance: 85, bearing: 60), course: 20))
      }
      if ProcessInfo.processInfo.arguments.contains("-demoWaypoint") {
        routeNotice = RouteNotice(
          kind: .waypoint(
            name: "Eibsee", lap: MetricsSnapshot.preview.lastLap, next: follower.status().waypoint))
      }
      if ProcessInfo.processInfo.arguments.contains("-demoClimb"), let climb = follower.climb(0) {
        routeNotice = RouteNotice(kind: .climb(climb))
      }
      if ProcessInfo.processInfo.arguments.contains("-demoClimbed") {
        routeNotice = RouteNotice(kind: .climbed(next: follower.climb(1)))
      }
      if ProcessInfo.processInfo.arguments.contains("-demoSteep") {
        routeNotice = RouteNotice(
          kind: .steep(SteepStretch(start: 100, end: 350, steepest: 38.4), ahead: 100))
      }
    }

    func startDemo() {
      settings = .defaults(for: .running)
      if ProcessInfo.processInfo.arguments.contains("-demoLayouts") {
        // One page of each layout, with the longest figures among them
        let fields: [DataField] = [
          .pace, .heartRate, .distance, .lapPace, .normalizedGradedPaceRolling, .ascent,
          .lastLapNormalizedGradedPace, .time,
        ]
        settings.pages = PageLayout.allCases.map { layout in
          DataPage(Array(fields.prefix(layout.rawValue - 1)) + [.elapsedTime])
        }
      }
      if ProcessInfo.processInfo.arguments.contains("-demoGraphics") {
        settings.colouredValues = true
        settings.pages = [
          DataPage([.pace, .distance, .time, .lapPace, .heartRateZoneArc]),
          DataPage([.pace, .time, .heartRateTrend]),
          DataPage([.heartRate, .time, .paceAgainstAverage]),
          DataPage([.timeInZones]),
          DataPage([.ascent, .grade, .altitudeProfile]),
          DataPage([.lapPace, .lastLapPace, .lapBars]),
          DataPage([.lapProgress, .heartRateZoneArc, .gradeSlope, .cadenceBand]),
          DataPage([.time, .distance, .lapProgress]),
          // The small form of every graphic
          DataPage([
            .heartRateTrend, .paceTrend, .paceAgainstAverage, .timeInZones, .altitudeProfile,
            .lapBars, .powerZoneArc, .gradedPaceTrend,
          ]),
          Self.demoPage([.heartRate, .time, .pace, .heartRateTrend, .cadence, .distance],
            rows: [(3, .small), (1, .large), (2, .small)]),
          Self.demoPage([.routeProgress, .routeWaypoints], rows: [(1, .medium), (1, .medium)]),
          Self.demoPage([.kilometerBars, .climbRateBars], rows: [(1, .medium), (1, .medium)]),
          Self.demoPage([.lapHeartRateBars, .paceTarget, .cadenceTarget],
            rows: [(1, .large), (1, .medium), (1, .medium)]),
          DataPage([.goalRings]),
          Self.demoPage([.bestPower, .lapRace], rows: [(1, .large), (1, .medium)]),
          Self.demoPage([.paceHeartRate, .paceTrend], rows: [(1, .medium), (1, .medium)],
            styles: [nil, FieldStyle(display: "graph", minutes: 15, colour: "quantity", line: "target")]),
          // The small form of the new ones
          DataPage([
            .lapHeartRateBars, .paceTarget, .kilometerBars, .climbRateBars, .routeProgress,
            .bestPower, .lapRace, .goalRings,
          ]),
        ]
      }
      let mapFields = UserDefaults.standard.integer(forKey: "demoMapFields")
      if mapFields > 0 {
        settings.mapValues = [.distance, .ascent, .heartRate, .altitude, .pace, .elapsedTime]
        settings.setMapFieldCount(mapFields)
      }
      snapshot = .preview
      if ProcessInfo.processInfo.arguments.contains("-demoInterval") {
        // A step on target, and with -demoRest the recovery after it
        let rest = ProcessInfo.processInfo.arguments.contains("-demoRest")
        hasSession = true
        interval = rest ? .previewRest : .preview
        snapshot.power3s = rest ? 236 : 312
        runner = IntervalRunner(session: .preview, profile: nil)
      }
      if ProcessInfo.processInfo.arguments.contains("-demoLayouts") {
        snapshot.elapsedTime = 4365
        snapshot.distance = 12_340
      }
      gpsAccuracy = 5
      route = (0..<60).map {
        WebMercator.world(
          CLLocationCoordinate2D(
            latitude: 47.4210 + Double($0) * 0.0001, longitude: 10.9850 + Double($0) * 0.00005))
      }
      position = route.last
      // As the track above runs, and with -demoHeadingUp to the south-east
      let turns = ProcessInfo.processInfo.arguments.contains("-demoHeadingUp")
      direction.update(course: turns ? 130 : 19, speed: 2)
      settings.mapHeadingUp = turns
      let arguments = ProcessInfo.processInfo.arguments
      settings.overlay =
        arguments.contains("-demoSlope")
        ? .slope : arguments.contains("-demoAvalancheMap") ? .avalanche : .none
      settings.season =
        arguments.contains("-demoWinter")
        ? .winter : arguments.contains("-demoBike") ? .bike : .summer
      settings.mapHiddenLayers = nil
      if settings.overlay == .slope { settings.mapValues = [.slopeHere, .slopeAround] }
      if ProcessInfo.processInfo.arguments.contains("-demoRoute") { startDemoRoute() }
      if ProcessInfo.processInfo.arguments.contains("-demoSensorsLost") {
        SensorManager.shared.sensors.first.map {
          sensorNotice = SensorNotice(sensor: $0, isConnected: false)
        }
        snapshot.power = nil
        snapshot.power3s = nil
      }
      if let demo = UserDefaults.standard.string(forKey: "demoWeather") { startDemoWeather(demo) }
      state = .running
    }

    /// "snow", "storm", "old", "gone" or "none", through the real reckoning
    private func startDemoWeather(_ demo: String) {
      let now = Date()
      let age: TimeInterval = demo == "old" ? 5400 : demo == "gone" ? 7 * 3600 : 300
      let stops: [WeatherStop] = [
        ("Törlbach", 1500, 1090), ("Hochthörle", 2600, 1250), ("Gamsalm", 4100, 1330),
        ("Ziel", 5000, 1290),
      ].map {
        WeatherStop(name: $0.0, distance: $0.1, altitude: $0.2, latitude: 47.43, longitude: 10.99)
      }
      let stored = demo == "none"
        ? nil : WeatherStore.demo(at: now, age: age, hasStorm: demo == "storm", stops: stops)
      WeatherStore.shared.show(stored, problem: demo == "none" || age > 3600 ? "keine Verbindung" : nil)
      // An hour to the end: slow enough to walk into the snow
      let arrival: (Double) -> Date? = { $0 > 750 ? now + ($0 - 750) * 1.9 : nil }
      snapshot.weather = stored.map {
        WeatherStatus(
          $0.forecast, stops: $0.stops, at: now, altitude: 1015, course: 20, progress: 750,
          routeEnd: 5000, arrival: arrival)
      }
      var pressure = PressureTrend()
      for second in stride(from: 0.0, through: 3 * 3600, by: 60) {
        let share = second / (3 * 3600)
        pressure.add(
          pressure: 897 - 3.2 * share * share * 0.89, altitude: 1015, temperature: 0,
          at: now - 3 * 3600 + second)
      }
      snapshot.pressure = pressure
      settings.pages[0] = DataPage([.temperature, .feelsLike, .gusts, .precipitationStart])
      if settings.pages.count > 2 {
        settings.pages[1] = DataPage([.ascent, .verticalSpeed, .precipitationBars])
        settings.pages[2] = Self.demoPage(
          [.weatherProfile, .precipitationBars], rows: [(1, .large), (1, .small)])
      }
      if settings.pages.count > 3 { settings.pages[3] = DataPage([.windCompass]) }
      if ProcessInfo.processInfo.arguments.contains("-demoWeatherNotice"),
        let weather = snapshot.weather
      {
        var watch = WeatherWatch()
        // Until the word comes
        for minute in 0..<120 where routeNotice == nil {
          let date = now + Double(minute) * 60
          var later = WeatherStatus(
            stored!.forecast, stops: stored!.stops, at: date, altitude: 1015, arrival: arrival)
          later.age = weather.age
          routeNotice = watch.notice(later, arrival: arrival(5000), at: date).map {
            RouteNotice(kind: .weather($0))
          }
        }
      }
    }
  }
#endif

// MARK: - HealthKit

extension WorkoutManager: HKWorkoutSessionDelegate {
  func workoutSession(
    _ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
    from fromState: HKWorkoutSessionState, date: Date
  ) {
    DispatchQueue.main.async {
      guard workoutSession === self.session else { return }
      switch toState {
      case .running:
        self.clock.resume(at: date)
        self.state = .running
        self.save()
      case .paused:
        self.clock.pause(at: date)
        self.state = .paused
        self.save()
      case .ended: self.finish(at: date)
      default: break
      }
    }
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    DispatchQueue.main.async {
      guard workoutSession === self.session else { return }
      self.fail(error, of: self.file)
    }
  }
}

extension WorkoutManager: HKLiveWorkoutBuilderDelegate {
  func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}

  func workoutBuilder(
    _ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>
  ) {
    for type in collectedTypes {
      guard let quantityType = type as? HKQuantityType,
        let statistics = workoutBuilder.statistics(for: quantityType)
      else { continue }
      DispatchQueue.main.async { self.consume(quantityType, statistics) }
    }
  }

  private func consume(_ type: HKQuantityType, _ statistics: HKStatistics) {
    guard let metrics else { return }
    let recent = statistics.mostRecentQuantity()
    let sum = statistics.sumQuantity()
    let identifier = HKQuantityTypeIdentifier(rawValue: type.identifier)
    switch identifier {
    case .heartRate:
      if let value = recent?.doubleValue(for: .count().unitDivided(by: .minute())) {
        metrics.addHeartRate(value)
      }
    case .activeEnergyBurned:
      if let value = sum?.doubleValue(for: .kilocalorie()) { metrics.setCalories(value) }
    case .distanceWalkingRunning, .distanceCycling:
      if let value = sum?.doubleValue(for: .meter()) { metrics.setBuilderDistance(value) }
    case .stepCount:
      if let value = sum?.doubleValue(for: .count()) { metrics.setSteps(value) }
    case .runningPower, .cyclingPower:
      if let value = recent?.doubleValue(for: .watt()) { metrics.addPower(value) }
    case .cyclingCadence:
      if let value = recent?.doubleValue(for: .count().unitDivided(by: .minute())) {
        metrics.addCyclingCadence(value)
      }
    case .runningStrideLength:
      if let value = recent?.doubleValue(for: .meter()) { metrics.setStrideLength(value) }
    case .runningGroundContactTime:
      if let value = recent?.doubleValue(for: .secondUnit(with: .milli)) {
        metrics.setGroundContactTime(value)
      }
    case .runningVerticalOscillation:
      if let value = recent?.doubleValue(for: .meterUnit(with: .centi)) {
        metrics.setVerticalOscillation(value)
      }
    default:
      if #available(watchOS 11.0, *), identifier == .distanceCrossCountrySkiing,
        let value = sum?.doubleValue(for: .meter())
      {
        metrics.setBuilderDistance(value)
      }
    }
  }
}

// MARK: - Location

extension WorkoutManager: CLLocationManagerDelegate {
  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    DispatchQueue.main.async {
      for location in locations { self.handle(location) }
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
