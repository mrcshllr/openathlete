import CoreLocation
import XCTest

@testable import OpenAthleteWatch

final class WeatherTests: XCTestCase {
  /// 14:00 on a quarter of an hour, whatever the time zone
  private let noon = 1_798_722_000.0
  private func date(_ minutes: Double) -> Date { Date(timeIntervalSince1970: noon + minutes * 60) }

  private func hour(
    _ index: Int, snow: Double = 0, rain: Double = 0, gusts: Double = 30, code: Int = 3
  ) -> WeatherHour {
    WeatherHour(
      time: noon + Double(index) * 3600, precipitation: rain + snow * 0.7, snowfall: snow,
      code: code,
      temperature: -Double(index), feelsLike: -Double(index) - 6, wind: 20, windDirection: 65,
      gusts: gusts, freezingLevel: 1080)
  }

  private func forecast(
    hours: [WeatherHour]? = nil, places: [[WeatherHour]] = [], fallsFrom: Int? = nil,
    until: Int = 24, warnings: [WeatherWarning] = [], thunderFrom: Int? = nil
  ) -> WeatherForecast {
    let quarters = (0..<24).map { index -> WeatherStep in
      let falls = fallsFrom.map { index >= $0 && index < until } ?? false
      let thunders = thunderFrom.map { index >= $0 } ?? false
      return WeatherStep(
        time: noon + Double(index) * 900, precipitation: falls ? 0.4 : 0, snowfall: falls ? 0.3 : 0,
        code: thunders ? 95 : falls ? 73 : 3)
    }
    let here = hours ?? (0..<24).map { hour($0) }
    return WeatherForecast(
      fetchedAt: noon, source: .init(name: "Open-Meteo.com"),
      places: [.init(altitude: 1000, hours: here)]
        + places.map { .init(altitude: 1500, hours: $0) },
      quarters: quarters, sunsets: [noon + 9000], sunrises: [noon + 70_000], warnings: warnings,
      warningService: "dwd")
  }

  private func warning(_ event: String, from: Double, to: Double?, thunder: Bool) -> WeatherWarning
  {
    WeatherWarning(
      id: event, event: event, headline: event, isThunderstorm: thunder, severity: nil,
      onset: noon + from * 60, expires: to.map { noon + $0 * 60 })
  }

  // MARK: - What the pages show

  func testNowIsBetweenTheHoursAndAtTheAthletesAltitude() throws {
    let status = WeatherStatus(forecast(), at: date(30), altitude: 1400)
    // Half way to −1°, and 400 m higher
    XCTAssertEqual(try XCTUnwrap(status.now).temperature, -0.5 - 2.6, accuracy: 0.01)
    XCTAssertEqual(status.hours.first?.time, noon)
    XCTAssertEqual(status.quarters.map(\.time).first, noon + 1800)
    XCTAssertEqual(status.quarters.count, 8)
    XCTAssertFalse(status.isNight)
    XCTAssertTrue(WeatherStatus(forecast(), at: date(200)).isNight)
  }

  func testAnOldForecastSaysSoAndAVeryOldOneIsNotShown() {
    XCTAssertEqual(WeatherStatus(forecast(), at: date(59)).age, .current)
    let old = WeatherStatus(forecast(), at: date(90))
    XCTAssertEqual(old.age, .old)
    XCTAssertEqual(old.ageText(at: date(90)), "vor 1:30 h")
    XCTAssertNotNil(old.now)
    let gone = WeatherStatus(
      forecast(warnings: [warning("GEWITTER", from: 300, to: 500, thunder: true)]), at: date(361))
    XCTAssertEqual(gone.age, .gone)
    XCTAssertNil(gone.now)
    XCTAssertTrue(gone.quarters.isEmpty)
    // An official warning holds until its end
    XCTAssertEqual(gone.storm?.isOfficial, true)
    XCTAssertEqual(gone.stormText, "Gewitter jetzt möglich")
  }

  func testWhenItBeginsAndEnds() {
    let ahead = WeatherStatus(forecast(fallsFrom: 4, until: 8), at: date(5))
    XCTAssertEqual(
      ahead.falling,
      .init(kind: .snow, from: date(60), until: date(120), isNow: false))
    XCTAssertEqual(ahead.fallingText, "Schnee ab \(Format.clock(date(60)))")
    let within = WeatherStatus(forecast(fallsFrom: 4, until: 8), at: date(70))
    XCTAssertEqual(within.falling?.isNow, true)
    XCTAssertEqual(within.fallingText, "Schnee bis \(Format.clock(date(120)))")
    XCTAssertEqual(WeatherStatus(forecast(), at: date(5)).fallingText, "Vorerst trocken")
    // Beyond the quarters only the hour is known
    let hours = (0..<24).map { hour($0, rain: $0 >= 7 ? 1 : 0) }
    let later = WeatherStatus(forecast(hours: hours), at: date(5))
    XCTAssertEqual(later.fallingText, "Regen ab etwa \(Format.clock(date(420)))")
  }

  func testTheWindSeenByTheAthlete() {
    XCTAssertEqual(WeatherStatus.windWords(from: 65, course: 20), "von rechts vorn")
    XCTAssertEqual(WeatherStatus.windWords(from: 350, course: 80), "von links")
    XCTAssertEqual(WeatherStatus.windWords(from: 65, course: nil), "aus Nordost")
    XCTAssertEqual(WeatherStatus.degrees(-0.4), "0°")
    XCTAssertEqual(WeatherStatus.degrees(-3.4), "−3°")
  }

  func testTheWeatherAsTheAthleteComesBy() throws {
    let stops = [
      WeatherStop(name: "Alm", distance: 2000, altitude: 1200, latitude: 47, longitude: 11),
      WeatherStop(name: "Gipfel", distance: 8000, altitude: 1900, latitude: 47, longitude: 11),
    ]
    let calm = (0..<24).map { hour($0) }
    let snow = (0..<24).map { hour($0, snow: $0 >= 2 ? 1 : 0, gusts: 65, code: 73) }
    // 4 km an hour, 1 km done
    let status = WeatherStatus(
      forecast(places: [calm, snow]), stops: stops, at: date(0), progress: 1000, routeEnd: 11_000,
      arrival: { $0 > 1000 ? self.date(($0 - 1000) / 4000 * 60) : nil })
    XCTAssertEqual(status.stops.map(\.name), ["Alm", "Gipfel"])
    XCTAssertEqual(status.stops[1].arrival, date(105))
    XCTAssertEqual(status.hardestStop?.name, "Gipfel")
    let zone = try XCTUnwrap(status.zones.first)
    XCTAssertEqual(status.zones.count, 1)
    XCTAssertEqual(zone.kind, .snow)
    // It begins in two hours, 8 km from here
    XCTAssertEqual(zone.start, 9000, accuracy: 250)
    XCTAssertEqual(zone.end, 11_000, accuracy: 1)
    // Behind the athlete, a place is not shown
    let further = WeatherStatus(
      forecast(places: [calm, snow]), stops: stops, at: date(0), progress: 3000, routeEnd: 9000,
      arrival: { $0 > 3000 ? self.date(($0 - 3000) / 4000 * 60) : nil })
    XCTAssertEqual(further.stops.map(\.name), ["Gipfel"])
  }

  // MARK: - Told once

  func testRainAndStormAreToldOnce() {
    var watch = WeatherWatch()
    let rain = forecast(fallsFrom: 4)
    XCTAssertNil(watch.notice(WeatherStatus(rain, at: date(20)), arrival: nil, at: date(20)))
    guard
      case .change(let change) = watch.notice(
        WeatherStatus(rain, at: date(41)), arrival: nil, at: date(41))
    else { return XCTFail("no word before the snow") }
    XCTAssertEqual(change.title, "Schnee")
    XCTAssertEqual(change.minutes, 19)
    for minute in stride(from: 42.0, to: 130, by: 4) {
      var status = WeatherStatus(rain, at: date(minute))
      status.age = .current
      XCTAssertNil(watch.notice(status, arrival: nil, at: date(minute)), "\(minute)")
    }
  }

  func testAStormSaysWhetherTheEndIsReachedBefore() {
    var watch = WeatherWatch()
    let warned = forecast(warnings: [
      warning("GEWITTER", from: 60, to: 240, thunder: true),
      warning("STURMBÖEN", from: 60, to: 240, thunder: false),
    ])
    guard
      case .storm(let storm) = watch.notice(
        WeatherStatus(warned, at: date(0)), arrival: date(110), at: date(0))
    else { return XCTFail("no word before the storm") }
    XCTAssertTrue(storm.isOfficial)
    XCTAssertEqual(storm.late, 50)
    XCTAssertEqual(storm.others, ["Sturmböen"])
    XCTAssertNil(watch.notice(WeatherStatus(warned, at: date(10)), arrival: nil, at: date(10)))
    // Much earlier than told is news
    let earlier = forecast(warnings: [warning("GEWITTER", from: 20, to: 240, thunder: true)])
    XCTAssertNotNil(watch.notice(WeatherStatus(earlier, at: date(12)), arrival: nil, at: date(12)))
  }

  func testAnOldForecastDoesNotVibrate() {
    var watch = WeatherWatch()
    let status = WeatherStatus(forecast(fallsFrom: 6, thunderFrom: 7), at: date(75))
    XCTAssertEqual(status.age, .old)
    XCTAssertNil(watch.notice(status, arrival: nil, at: date(75)))
  }

  func testStrongGustsAreTold() {
    var watch = WeatherWatch()
    let hours = (0..<24).map { hour($0, gusts: $0 >= 1 ? 70 : 30) }
    XCTAssertNil(
      watch.notice(WeatherStatus(forecast(hours: hours), at: date(10)), arrival: nil, at: date(10)))
    guard
      case .change(let change) = watch.notice(
        WeatherStatus(forecast(hours: hours), at: date(35)), arrival: nil, at: date(35))
    else { return XCTFail("no word before the wind") }
    XCTAssertEqual(change.title, "Starke Böen")
    XCTAssertEqual(change.minutes, 25)
    XCTAssertEqual(change.gusts, 70)
  }

  // MARK: - The barometer

  func testClimbingIsNoWeather() {
    var steady = PressureTrend()
    var falling = PressureTrend()
    XCTAssertNil(steady.direction)
    for minute in 0...180 {
      let altitude = 1000 + Double(minute) * 2
      // What the air weighs up there, at 0 degrees below
      let temperature = -0.0065 * (altitude - 1000)
      func pressure(_ sea: Double) -> Double {
        let lapse = 0.0065 * altitude
        return sea * pow(1 - lapse / (temperature + lapse + 273.15), 5.257)
      }
      steady.add(
        pressure: pressure(1015), altitude: altitude, temperature: temperature,
        at: date(Double(minute)))
      falling.add(
        pressure: pressure(1015 - Double(minute) / 60), altitude: altitude,
        temperature: temperature, at: date(Double(minute)))
    }
    XCTAssertEqual(steady.direction, .steady)
    XCTAssertEqual(falling.direction, .falling)
    XCTAssertEqual(try XCTUnwrap(falling.change), -2.9, accuracy: 0.1)
  }

  // MARK: - Kept on the watch

  private func store() throws -> (WeatherStore, URL) {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    addTeardownBlock { try? FileManager.default.removeItem(at: folder) }
    return (WeatherStore(directory: folder), folder)
  }

  private func place(_ latitude: Double = 47.42, altitude: Double = 1000) -> WeatherStore.Place {
    .init(coordinate: .init(latitude: latitude, longitude: 10.98), altitude: altitude)
  }

  func testWhenANewForecastIsAskedFor() throws {
    let (store, folder) = try store()
    XCTAssertTrue(store.isOutdated(at: place(), stops: [], now: date(0)))
    let stops = [
      WeatherStop(name: "Alm", distance: 2000, altitude: 1200, latitude: 47.43, longitude: 10.99)
    ]
    try store.take(JSONEncoder().encode(forecast()), place: place(), stops: stops)
    XCTAssertFalse(store.isOutdated(at: place(), stops: stops, now: date(29)))
    XCTAssertTrue(store.isOutdated(at: place(), stops: stops, now: date(31)))
    XCTAssertTrue(store.isOutdated(at: place(47.48), stops: stops, now: date(1)))
    XCTAssertTrue(store.isOutdated(at: place(altitude: 1450), stops: stops, now: date(1)))
    // A stop behind does not matter, one of another route does
    XCTAssertFalse(store.isOutdated(at: place(), stops: [], now: date(1)))
    var other = stops[0]
    other.distance = 3000
    XCTAssertTrue(store.isOutdated(at: place(), stops: [other], now: date(1)))
    // The next start still knows it, but not far away
    let again = WeatherStore(directory: folder)
    XCTAssertEqual(again.stored?.forecast, forecast())
    XCTAssertNotNil(again.usable(at: place(47.5)))
    XCTAssertNil(again.usable(at: place(48)))
  }

  func testAnAnswerWithoutHoursIsNone() throws {
    let (store, _) = try store()
    let empty = forecast(hours: [])
    XCTAssertThrowsError(
      try store.take(JSONEncoder().encode(empty), place: place(), stops: []))
    XCTAssertNil(store.stored)
  }

  func testAsksForTheAthletesPlaceFirst() {
    let stop = WeatherStop(
      name: "Alm", distance: 2000, altitude: 1200.4, latitude: 47.43, longitude: 10.99)
    XCTAssertEqual(
      WeatherStore.path(place(), [stop]),
      "weather-forecast?places=47.4200,10.9800,1000%3B47.4300,10.9900,1200")
  }
}
