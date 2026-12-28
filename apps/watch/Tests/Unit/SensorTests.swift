import CoreLocation
import XCTest

@testable import OpenAthleteWatch

/// The athlete's own sensors: their bytes, their log, and what the metrics
/// make of them
final class SensorTests: XCTestCase {
  private let start = Date(timeIntervalSince1970: 1_800_000_000)

  func testReadsHeartRate() {
    XCTAssertEqual(SensorData.heartRate(Data([0x00, 152])), 152)
    XCTAssertEqual(SensorData.heartRate(Data([0x01, 0x04, 0x01])), 260)
    // With beat-to-beat intervals behind it, as the Polar H10 sends them
    XCTAssertEqual(SensorData.heartRate(Data([0x10, 62, 0xE8, 0x03])), 62)
    // The strap knows that it does not touch the skin
    XCTAssertNil(SensorData.heartRate(Data([0b100, 80])))
    XCTAssertEqual(SensorData.heartRate(Data([0b110, 80])), 80)
    XCTAssertNil(SensorData.heartRate(Data([0x00, 0])))
    XCTAssertNil(SensorData.heartRate(Data([0x01, 80])))
    XCTAssertNil(SensorData.heartRate(Data()))
  }

  func testReadsFootPodAndPower() {
    XCTAssertEqual(
      SensorData.footPod(Data([0x00, 0x00, 0x03, 87])), FootPodReading(speed: 3, cadence: 87))
    XCTAssertNil(SensorData.footPod(Data([0x00, 0x00, 0x03])))
    XCTAssertEqual(SensorData.power(Data([0, 0, 0x12, 0x01])), 274)
    XCTAssertEqual(SensorData.power(Data([0, 0, 0xFF, 0xFF])), 0)
    // A slice does not begin at 0
    XCTAssertEqual(SensorData.power(Data([9, 0, 0, 0x12, 0x01]).dropFirst()), 274)
  }

  func testCadenceOfOneFootIsDoubled() {
    XCTAssertEqual(StepCadence.countsOneFoot(FootPodReading(speed: 3, cadence: 86)), true)
    XCTAssertEqual(StepCadence.countsOneFoot(FootPodReading(speed: 3, cadence: 172)), false)
    // Walking, 100 can be either
    XCTAssertNil(StepCadence.countsOneFoot(FootPodReading(speed: 1.4, cadence: 100)))
    XCTAssertEqual(StepCadence.steps(86, countsOneFoot: true), 172)
    XCTAssertEqual(StepCadence.steps(172, countsOneFoot: false), 172)
    XCTAssertNil(StepCadence.steps(100, countsOneFoot: nil))
  }

  func testLogCountsDropsAndSilence() {
    var log = SensorLog(start: start, isConnected: false, isActive: true)
    log.found(at: start.addingTimeInterval(10))
    log.read("Leistung", at: start.addingTimeInterval(11))
    log.read("Leistung", at: start.addingTimeInterval(18))
    log.lost(at: start.addingTimeInterval(20), isActive: false, reason: nil)
    log.lost(at: start.addingTimeInterval(21), isActive: false, reason: nil)
    log.found(at: start.addingTimeInterval(50))
    log.read("Leistung", at: start.addingTimeInterval(51))
    log.lost(at: start.addingTimeInterval(90), isActive: true, reason: "x")
    log.finish(at: start.addingTimeInterval(100))
    XCTAssertEqual(log.drops.map(\.duration), [10, 30, 10])
    XCTAssertEqual(log.drops.map(\.wasActive), [true, false, true])
    XCTAssertEqual(log.connectedShare, 0.5, accuracy: 0.001)
    // The time away is no silence of a connected sensor
    XCTAssertEqual(log.longestSilence, 7)
    XCTAssertEqual(log.received, ["Leistung"])
  }

  /// A watch that counts 2.5 m/s in bursts beside a foot pod at 3 m/s
  private func run(
    _ engine: MetricsEngine, _ seconds: ClosedRange<Int>, footPod: Bool, power: Bool = true
  ) {
    for t in seconds {
      if t % 5 == 0 { engine.setBuilderDistance(Double(t) * 2.5) }
      engine.setSteps(Double(t) * 160 / 60)
      engine.addPower(200)
      engine.addHeartRate(120)
      if footPod {
        engine.addFootPod(pace: 3, distance: 3, cadence: 174)
        if power { engine.addSensorPower(274) }
        engine.addStrapHeartRate(150)
      }
      engine.tick(
        now: start.addingTimeInterval(Double(t)), activeTime: Double(t), elapsedTime: Double(t),
        isActive: true)
    }
  }

  func testSensorsComeBeforeTheWatch() {
    let engine = MetricsEngine(sport: .running, profile: nil)
    run(engine, 1...100, footPod: true)
    let m = engine.snapshot
    XCTAssertEqual(m.distance, 300, accuracy: 0.01)
    XCTAssertEqual(engine.footPodDistance, 300, accuracy: 0.01)
    XCTAssertEqual(m.speed ?? 0, 3, accuracy: 0.01)
    XCTAssertEqual(m.cadence, 174)
    XCTAssertEqual(m.power, 274)
    XCTAssertEqual(m.heartRate, 150)
  }

  func testLateSensorDoesNotCountTheWayTwice() {
    let engine = MetricsEngine(sport: .running, profile: nil)
    run(engine, 1...100, footPod: false)
    XCTAssertEqual(engine.snapshot.distance, 250, accuracy: 0.01)
    XCTAssertEqual(engine.snapshot.power, 200)
    run(engine, 101...200, footPod: true)
    XCTAssertEqual(engine.snapshot.distance, 550, accuracy: 0.01)
    XCTAssertEqual(engine.snapshot.power, 274)
  }

  func testLostSensorsLeaveTheRestToTheWatch() {
    let engine = MetricsEngine(sport: .running, profile: nil)
    run(engine, 1...100, footPod: true)
    engine.forgetFootPod()
    engine.forgetStrap()
    run(engine, 101...140, footPod: false)
    let m = engine.snapshot
    // Never the watch's power beside the pod's
    XCTAssertNil(m.power)
    XCTAssertEqual(m.averagePower, 274)
    XCTAssertEqual(m.heartRate, 120)
    XCTAssertEqual(m.cadence ?? 0, 160, accuracy: 6)
    // Apple Health's meters hold the pod's: only the GPS may go on counting
    XCTAssertEqual(m.distance, 300, accuracy: 0.01)
    run(engine, 141...150, footPod: true)
    XCTAssertEqual(engine.snapshot.distance, 330, accuracy: 0.01)
    XCTAssertEqual(engine.snapshot.power, 274)
  }

  func testGPSCountsOnAfterTheFootPod() {
    let engine = MetricsEngine(sport: .running, profile: nil)
    func fix(_ t: Int) {
      engine.addLocation(
        CLLocation(
          coordinate: CLLocationCoordinate2D(latitude: 47 + Double(t) * 3 / 111_195, longitude: 11),
          altitude: 700, horizontalAccuracy: 5, verticalAccuracy: 5, course: 0, courseAccuracy: 5,
          speed: 3, speedAccuracy: 0.4, timestamp: start.addingTimeInterval(Double(t))),
        counting: true)
    }
    for t in 1...100 {
      fix(t)
      run(engine, t...t, footPod: true)
    }
    engine.forgetFootPod()
    for t in 101...200 {
      fix(t)
      run(engine, t...t, footPod: false)
    }
    XCTAssertEqual(engine.snapshot.distance, 600, accuracy: 10)
  }

  func testReadsCranks() {
    // Power 250 W, then the turns
    XCTAssertEqual(
      SensorData.powerCranks(Data([0x20, 0, 250, 0, 0x0A, 0, 0x00, 0x04])),
      CrankTurns(count: 10, time: 1024))
    // Behind balance, torque and wheel
    XCTAssertEqual(
      SensorData.powerCranks(
        Data([0x35, 0, 250, 0, 100, 1, 1, 9, 9, 9, 9, 9, 9, 0x0A, 0, 0x00, 0x04])),
      CrankTurns(count: 10, time: 1024))
    XCTAssertNil(SensorData.powerCranks(Data([0, 0, 250, 0])))
    XCTAssertNil(SensorData.powerCranks(Data([0x20, 0, 250, 0, 0x0A])))
    XCTAssertEqual(
      SensorData.cadenceCranks(Data([0b10, 0x0A, 0, 0x00, 0x04])),
      CrankTurns(count: 10, time: 1024))
    XCTAssertEqual(
      SensorData.cadenceCranks(Data([0b11, 9, 9, 9, 9, 9, 9, 0x0A, 0, 0x00, 0x04])),
      CrankTurns(count: 10, time: 1024))
    XCTAssertNil(SensorData.cadenceCranks(Data([0b01, 9, 9, 9, 9, 9, 9])))
    XCTAssertNil(SensorData.cadenceCranks(Data()))
  }

  func testCadenceFromCrankTurns() {
    var cadence = CrankCadence()
    func read(_ count: Int, _ time: Int, _ second: Double) -> Double? {
      cadence.read(CrankTurns(count: count, time: time), at: start.addingTimeInterval(second))
    }
    XCTAssertNil(read(65535, 65024, 0))
    // Both counters start over
    XCTAssertEqual(read(0, 256, 1) ?? 0, 80, accuracy: 0.01)
    XCTAssertNil(read(0, 256, 2))
    XCTAssertEqual(read(0, 256, 5), 0)
    // The turn that ends the rest says nothing about the pace after it
    XCTAssertNil(read(1, 20736, 21))
    XCTAssertEqual(read(2, 21419, 22) ?? 0, 90, accuracy: 0.1)
    // Nor does one after a silence longer than the sensor's clock
    XCTAssertNil(read(120, 22000, 100))
  }

  func testBikeSensorComesBeforeTheWatch() {
    let engine = MetricsEngine(sport: .roadBike, profile: nil)
    func ride(_ seconds: ClosedRange<Int>, sensor: Bool) {
      for t in seconds {
        if sensor {
          engine.addSensorPower(250)
          engine.addSensorCyclingCadence(90)
        }
        engine.addPower(200)
        engine.addCyclingCadence(70)
        engine.setBuilderDistance(Double(t) * 8)
        engine.tick(
          now: start.addingTimeInterval(Double(t)), activeTime: Double(t), elapsedTime: Double(t),
          isActive: true)
      }
    }
    ride(1...60, sensor: true)
    XCTAssertEqual(engine.snapshot.power, 250)
    XCTAssertEqual(engine.snapshot.cadence, 90)
    XCTAssertEqual(engine.snapshot.distance, 480, accuracy: 0.01)
    engine.forgetBikeSensor()
    engine.tick(
      now: start.addingTimeInterval(61), activeTime: 61, elapsedTime: 61, isActive: true)
    XCTAssertNil(engine.snapshot.cadence)
    ride(62...70, sensor: false)
    XCTAssertNil(engine.snapshot.power)
    XCTAssertEqual(engine.snapshot.cadence, 70)
  }

  /// watchOS gives an app two connections
  func testNoSportNeedsMoreSensorsThanCanConnect() {
    for sport in Sport.allCases {
      XCTAssertLessThanOrEqual(
        SensorKind.allCases.filter { $0.serves(sport) }.count, SensorManager.maxConnections)
    }
  }

  func testUnwantedValuesStayTheWatchs() {
    let engine = MetricsEngine(sport: .running, profile: nil)
    for t in 1...100 {
      engine.addFootPod(pace: nil, distance: nil, cadence: nil)
      run(engine, t...t, footPod: false)
    }
    XCTAssertEqual(engine.snapshot.distance, 250, accuracy: 0.01)
    XCTAssertEqual(engine.snapshot.power, 200)
    XCTAssertEqual(engine.footPodDistance, 0)
  }
}
