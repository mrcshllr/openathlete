import Foundation

/// A figure a data page can show. The raw value is stored in the settings:
/// never rename a case, only add new ones.
enum DataField: String, CaseIterable, Codable, Identifiable, Hashable {
  // Time
  case time, elapsedTime, clock
  // Distance and speed
  case distance, pace, averagePace, speed, averageSpeed, maxSpeed
  case gradeAdjustedPace, normalizedGradedPace
  // Heart rate
  case heartRate, averageHeartRate, maxHeartRate, heartRateZone, heartRatePercentMax
  // Power
  case power, power3s, averagePower, normalizedPower, maxPower, powerZone
  // Cadence and running form
  case cadence, averageCadence, strideLength, groundContactTime, verticalOscillation
  // Altitude
  case altitude, ascent, descent, grade, verticalSpeed, averageAscentSpeed
  // Energy
  case calories
  // Laps
  case lapNumber, lapTime, lapDistance, lapPace, lapSpeed, lapHeartRate, lapPower
  case lapNormalizedGradedPace, lapAscent, lapAscentSpeed
  case lastLapTime, lastLapPace, lastLapSpeed
  // Planned session
  case stepRemaining, stepTarget
  // Added later: kept at the end, as the raw values are stored
  case normalizedGradedPaceRolling, lastLapNormalizedGradedPace
  // Graphic fields
  case heartRateZoneArc, powerZoneArc
  case heartRateTrend, paceTrend, gradedPaceTrend, powerTrend
  case paceAgainstAverage, timeInZones, altitudeProfile, lapBars, lapProgress
  case gradeSlope, cadenceBand
  // Planned session, added later
  case stepValue, stepAverage, stepNumber
  // Route: to the next waypoint, and to the end
  case waypointDistance, waypointAscent, waypointDescent, waypointTime, waypointArrival
  case endDistance, endAscent, endDescent, endTime, endArrival
  // Route: what is left of the climb the athlete is on, else of the next one
  case climbDistance, climbAscent, climbGrade, climbTime
  // The ground around, from the heights of the vector map
  case slopeHere, slopeAround
  // Graphic fields, added later
  case lapHeartRateBars, paceTarget, kilometerBars, climbRateBars, routeProgress
  case routeWaypoints, bestPower, cadenceTarget, lapRace, goalRings, paceHeartRate
  // Weather
  case temperature, feelsLike, gusts, precipitationStart
  case precipitationBars, weatherProfile, windCompass

  var id: String { rawValue }

  /// The groups of the field picker. A field that belongs to several (VAM:
  /// altitude and speed) is listed in each
  enum Category: String, CaseIterable, Identifiable {
    case graphic = "Grafik"
    case time = "Zeit"
    case distance = "Distanz"
    case pace = "Pace"
    case speed = "Geschwindigkeit"
    case altitude = "Höhe"
    case heartRate = "Puls"
    case power = "Leistung"
    case form = "Kadenz & Laufstil"
    case lap = "Runde"
    case session = "Intervall"
    case route = "Route"
    case weather = "Wetter"
    case other = "Sonstiges"
    var id: String { rawValue }
  }

  var categories: [Category] {
    switch self {
    case .time, .elapsedTime: return [.time]
    case .clock: return [.time, .other]
    case .distance: return [.distance]
    case .pace, .averagePace, .gradeAdjustedPace, .normalizedGradedPace,
      .normalizedGradedPaceRolling:
      return [.pace]
    case .speed, .averageSpeed, .maxSpeed: return [.speed]
    case .heartRate, .averageHeartRate, .maxHeartRate, .heartRateZone, .heartRatePercentMax:
      return [.heartRate]
    case .power, .power3s, .averagePower, .normalizedPower, .maxPower, .powerZone:
      return [.power]
    case .cadence, .averageCadence, .strideLength, .groundContactTime, .verticalOscillation:
      return [.form]
    case .altitude, .ascent, .descent, .grade: return [.altitude]
    case .verticalSpeed, .averageAscentSpeed: return [.altitude, .speed]
    case .calories: return [.other]
    case .lapNumber: return [.lap]
    case .lapTime, .lastLapTime: return [.lap, .time]
    case .lapDistance: return [.lap, .distance]
    case .lapPace, .lapNormalizedGradedPace, .lastLapPace, .lastLapNormalizedGradedPace:
      return [.lap, .pace]
    case .lapSpeed, .lastLapSpeed: return [.lap, .speed]
    case .lapHeartRate: return [.lap, .heartRate]
    case .lapPower: return [.lap, .power]
    case .lapAscent: return [.lap, .altitude]
    case .lapAscentSpeed: return [.lap, .altitude, .speed]
    case .heartRateZoneArc, .heartRateTrend, .timeInZones: return [.graphic, .heartRate]
    case .powerZoneArc, .powerTrend: return [.graphic, .power]
    case .paceTrend, .paceAgainstAverage: return [.graphic, .pace, .speed]
    case .gradedPaceTrend: return [.graphic, .pace]
    case .altitudeProfile, .gradeSlope: return [.graphic, .altitude]
    case .lapBars, .lapProgress: return [.graphic, .lap]
    case .cadenceBand: return [.graphic, .form]
    case .stepRemaining: return [.session, .time, .distance]
    case .stepTarget, .stepValue, .stepAverage, .stepNumber: return [.session]
    case .waypointDistance, .endDistance, .climbDistance: return [.route, .distance]
    case .waypointAscent, .waypointDescent, .endAscent, .endDescent, .climbAscent, .climbGrade:
      return [.route, .altitude]
    case .waypointTime, .waypointArrival, .endTime, .endArrival, .climbTime:
      return [.route, .time]
    case .slopeHere, .slopeAround: return [.altitude]
    case .lapHeartRateBars: return [.graphic, .lap, .heartRate]
    case .paceTarget, .kilometerBars: return [.graphic, .pace, .speed]
    case .climbRateBars: return [.graphic, .altitude, .speed]
    case .routeProgress: return [.graphic, .route, .altitude]
    case .routeWaypoints: return [.graphic, .route, .distance]
    case .bestPower: return [.graphic, .power]
    case .cadenceTarget: return [.graphic, .form]
    case .lapRace: return [.graphic, .lap, .distance]
    case .goalRings: return [.graphic, .session]
    case .paceHeartRate: return [.graphic, .heartRate, .pace]
    case .temperature, .feelsLike, .gusts, .precipitationStart: return [.weather]
    case .precipitationBars, .windCompass: return [.graphic, .weather]
    case .weatherProfile: return [.graphic, .weather, .route]
    }
  }

  // One name for one meaning, in the picker and on the watch face: every
  // average carries Ø, the weighted ones (NGP, NP) included; the live value
  // has the bare name; R- is the current lap, LR- the last one. WP- is what is
  // left to the next waypoint, ENDE- to the end of the route, ANST- to the top
  // of the climb.

  /// The name in the field picker
  var title: String {
    switch self {
    case .time: return "Trainingszeit"
    case .elapsedTime: return "Gesamtzeit"
    case .clock: return "Uhrzeit"
    case .distance: return "Distanz"
    case .pace: return "Pace"
    case .averagePace: return "Pace Ø"
    case .speed: return "Geschwindigkeit"
    case .averageSpeed: return "Geschwindigkeit Ø"
    case .maxSpeed: return "Geschwindigkeit max"
    case .gradeAdjustedPace: return "NGP aktuell"
    case .normalizedGradedPace: return "NGP Ø gesamt"
    case .normalizedGradedPaceRolling: return "NGP Ø letzte Minuten"
    case .lastLapNormalizedGradedPace: return "Letzte Runde NGP Ø"
    case .heartRate: return "Puls"
    case .averageHeartRate: return "Puls Ø"
    case .maxHeartRate: return "Puls max"
    case .heartRateZone: return "Pulszone"
    case .heartRatePercentMax: return "Puls % max"
    case .power: return "Leistung"
    case .power3s: return "Leistung Ø 3 s"
    case .averagePower: return "Leistung Ø"
    case .normalizedPower: return "NP Ø"
    case .maxPower: return "Leistung max"
    case .powerZone: return "Leistungszone"
    case .cadence: return "Kadenz"
    case .averageCadence: return "Kadenz Ø"
    case .strideLength: return "Schrittlänge"
    case .groundContactTime: return "Bodenkontaktzeit"
    case .verticalOscillation: return "Vertikale Bewegung"
    case .altitude: return "Höhe"
    case .ascent: return "Aufstieg"
    case .descent: return "Abstieg"
    case .grade: return "Steigung"
    case .verticalSpeed: return "VAM"
    case .averageAscentSpeed: return "VAM Ø"
    case .calories: return "Kalorien"
    case .lapNumber: return "Runde Nr."
    case .lapTime: return "Runde Zeit"
    case .lapDistance: return "Runde Distanz"
    case .lapPace: return "Runde Pace Ø"
    case .lapSpeed: return "Runde Geschw. Ø"
    case .lapHeartRate: return "Runde Puls Ø"
    case .lapPower: return "Runde Leistung Ø"
    case .lapNormalizedGradedPace: return "Runde NGP Ø"
    case .lapAscent: return "Runde Aufstieg"
    case .lapAscentSpeed: return "Runde VAM Ø"
    case .lastLapTime: return "Letzte Runde Zeit"
    case .lastLapPace: return "Letzte Runde Pace Ø"
    case .lastLapSpeed: return "Letzte Runde Geschw. Ø"
    case .stepRemaining: return "Schritt verbleibend"
    case .stepTarget: return "Schritt Ziel"
    case .heartRateZoneArc: return "Puls Zonenbogen"
    case .powerZoneArc: return "Leistung Zonenbogen"
    case .heartRateTrend: return "Puls Verlauf"
    case .paceTrend: return "Pace/Geschw. Verlauf"
    case .gradedPaceTrend: return "NGP Verlauf"
    case .powerTrend: return "Leistung Verlauf"
    case .paceAgainstAverage: return "Pace/Geschw. gegen Ø"
    case .timeInZones: return "Zeit in Zonen"
    case .altitudeProfile: return "Höhenprofil"
    case .lapBars: return "Rundenvergleich"
    case .lapProgress: return "Runde Fortschritt"
    case .gradeSlope: return "Steigung Bild"
    case .cadenceBand: return "Kadenz gegen Ø"
    case .stepValue: return "Schritt Messwert"
    case .stepAverage: return "Schritt Messwert Ø"
    case .stepNumber: return "Schritt Nr."
    case .waypointDistance: return "Wegpunkt Distanz"
    case .waypointAscent: return "Wegpunkt Aufstieg"
    case .waypointDescent: return "Wegpunkt Abstieg"
    case .waypointTime: return "Wegpunkt ETE (Restzeit)"
    case .waypointArrival: return "Wegpunkt ETA (Ankunft)"
    case .endDistance: return "Ende Distanz"
    case .endAscent: return "Ende Aufstieg"
    case .endDescent: return "Ende Abstieg"
    case .endTime: return "Ende ETE (Restzeit)"
    case .endArrival: return "Ende ETA (Ankunft)"
    case .climbDistance: return "Anstieg Distanz"
    case .climbAscent: return "Anstieg Aufstieg"
    case .climbGrade: return "Anstieg Steigung Ø"
    case .climbTime: return "Anstieg ETE (Restzeit)"
    case .slopeHere: return "Hang hier"
    case .slopeAround: return "Hang Umkreis 50 m"
    case .lapHeartRateBars: return "Puls je Runde"
    case .paceTarget: return "Pace/Geschw. im Zielband"
    case .kilometerBars: return "Kilometer gegen Ø"
    case .climbRateBars: return "VAM Verlauf"
    case .routeProgress: return "Aufstieg der Route"
    case .routeWaypoints: return "Wegpunkte der Route"
    case .bestPower: return "Beste Leistung heute"
    case .cadenceTarget: return "Kadenz im Zielband"
    case .lapRace: return "Rennen gegen letzte Runde"
    case .goalRings: return "Zielringe"
    case .paceHeartRate: return "Puls und Pace"
    case .temperature: return "Temperatur"
    case .feelsLike: return "Gefühlte Temperatur"
    case .gusts: return "Böen"
    case .precipitationStart: return "Regen oder Schnee ab"
    case .precipitationBars: return "Niederschlag 2 Stunden"
    case .weatherProfile: return "Wetter im Höhenprofil"
    case .windCompass: return "Wind zur Laufrichtung"
    }
  }

  /// The label above the value on the watch face: short
  var label: String {
    switch self {
    case .time: return "ZEIT"
    case .elapsedTime: return "GESAMTZEIT"
    case .clock: return "UHR"
    case .distance: return "DISTANZ"
    case .pace: return "PACE"
    case .averagePace: return "PACE Ø"
    case .speed: return "KM/H"
    case .averageSpeed: return "KM/H Ø"
    case .maxSpeed: return "KM/H MAX"
    case .gradeAdjustedPace: return "NGP AKTUELL"
    case .normalizedGradedPace: return "NGP Ø GESAMT"
    case .normalizedGradedPaceRolling: return "NGP Ø LETZTE MIN"
    case .lastLapNormalizedGradedPace: return "LR-NGP Ø"
    case .heartRate: return "PULS"
    case .averageHeartRate: return "PULS Ø"
    case .maxHeartRate: return "PULS MAX"
    case .heartRateZone: return "PULSZONE"
    case .heartRatePercentMax: return "PULS % MAX"
    case .power: return "WATT"
    case .power3s: return "WATT Ø 3S"
    case .averagePower: return "WATT Ø"
    case .normalizedPower: return "NP Ø"
    case .maxPower: return "WATT MAX"
    case .powerZone: return "WATTZONE"
    case .cadence: return "KADENZ"
    case .averageCadence: return "KADENZ Ø"
    case .strideLength: return "SCHRITTLÄNGE"
    case .groundContactTime: return "BODENK."
    case .verticalOscillation: return "VERT. OSZ."
    case .altitude: return "HÖHE"
    case .ascent: return "AUFSTIEG"
    case .descent: return "ABSTIEG"
    case .grade: return "STEIGUNG"
    case .verticalSpeed: return "VAM"
    case .averageAscentSpeed: return "VAM Ø"
    case .calories: return "KCAL"
    case .lapNumber: return "RUNDE"
    case .lapTime: return "R-ZEIT"
    case .lapDistance: return "R-DISTANZ"
    case .lapPace: return "R-PACE Ø"
    case .lapSpeed: return "R-KM/H Ø"
    case .lapHeartRate: return "R-PULS Ø"
    case .lapPower: return "R-WATT Ø"
    case .lapNormalizedGradedPace: return "R-NGP Ø"
    case .lapAscent: return "R-AUFSTIEG"
    case .lapAscentSpeed: return "R-VAM Ø"
    case .lastLapTime: return "LR-ZEIT"
    case .lastLapPace: return "LR-PACE Ø"
    case .lastLapSpeed: return "LR-KM/H Ø"
    case .stepRemaining: return "REST"
    case .stepTarget: return "ZIEL"
    case .heartRateZoneArc, .heartRateTrend: return "PULS"
    case .powerZoneArc, .powerTrend: return "WATT"
    // On a bike or skis the cell writes KM/H
    case .paceTrend, .paceAgainstAverage: return "PACE"
    case .gradedPaceTrend: return "NGP"
    case .timeInZones: return "ZEIT IN ZONEN"
    case .altitudeProfile: return "HÖHE"
    case .lapBars: return "RUNDEN Ø"
    case .lapProgress: return "RUNDE"
    case .gradeSlope: return "STEIGUNG"
    case .cadenceBand: return "KADENZ"
    // The recording names the measure of the step's target instead
    case .stepValue: return "MESSWERT"
    case .stepAverage: return "MESSWERT Ø"
    case .stepNumber: return "SCHRITT"
    case .waypointDistance: return "WP-DISTANZ"
    case .waypointAscent: return "WP-AUFSTIEG"
    case .waypointDescent: return "WP-ABSTIEG"
    case .waypointTime: return "WP-ETE"
    case .waypointArrival: return "WP-ETA"
    case .endDistance: return "ENDE-DISTANZ"
    case .endAscent: return "ENDE-AUFSTIEG"
    case .endDescent: return "ENDE-ABSTIEG"
    case .endTime: return "ENDE-ETE"
    case .endArrival: return "ENDE-ETA"
    case .climbDistance: return "ANST-DISTANZ"
    case .climbAscent: return "ANST-AUFSTIEG"
    case .climbGrade: return "ANST-STEIGUNG Ø"
    case .climbTime: return "ANST-ETE"
    case .slopeHere: return "HANG HIER"
    case .slopeAround: return "HANG 50 M"
    case .lapHeartRateBars: return "R-PULS Ø"
    // On a bike or skis the cell writes KM/H
    case .paceTarget: return "PACE"
    case .kilometerBars: return "KM GEGEN Ø"
    case .climbRateBars: return "VAM"
    case .routeProgress: return "HM ROUTE"
    case .routeWaypoints: return "ROUTE"
    case .bestPower: return "BESTE WATT"
    case .cadenceTarget: return "KADENZ"
    case .lapRace: return "GEGEN LR"
    case .goalRings: return "ZIELE"
    case .paceHeartRate: return "ENTKOPPLUNG"
    case .temperature: return "TEMPERATUR"
    case .feelsLike: return "GEFÜHLT"
    case .gusts: return "BÖEN"
    // SCHNEE AB, REGEN BIS …, by what is foreseen
    case .precipitationStart: return "NIEDERSCHLAG"
    case .precipitationBars: return "NIEDERSCHL."
    case .weatherProfile: return "NULL GRAD"
    case .windCompass: return "BÖEN"
    }
  }

  /// What the field shows, under its name in the picker, where the names
  /// alone leave open which one to take
  func explanation(ngpMinutes: Int) -> String? {
    switch self {
    case .gradeAdjustedPace:
      return "So schnell wärst du jetzt gerade mit gleicher Anstrengung in der Ebene"
    case .normalizedGradedPaceRolling:
      return "Schnitt der letzten \(ngpMinutes) Minuten, was davor war, zählt nicht"
    case .normalizedGradedPace:
      return "Schnitt vom Start bis jetzt"
    case .climbDistance, .climbAscent, .climbGrade, .climbTime:
      return "Was vom Anstieg der Route übrig ist, auf dem du bist; sonst der nächste voraus"
    case .slopeHere:
      return "Neigung des Geländes, wo du stehst, aus der Vektorkarte"
    case .slopeAround:
      return "Steilste Stelle im Umkreis von 50 m, aus der Vektorkarte"
    case .paceTarget:
      return "Ziel des Schritts, sonst der Bereich des Pace-Alarms"
    case .goalRings:
      return "Strecke, Zeit und Höhenmeter der geplanten Einheit, sonst der Route"
    case .bestPower:
      return "Beste Watt über 5 s, 1, 5 und 20 min, daneben deine Bestmarke"
    case .paceHeartRate:
      return "Gehen die Linien auseinander, kostet die gleiche Pace mehr Puls"
    case .temperature, .feelsLike:
      return "Vorhersage für deine Höhe, nicht gemessen"
    case .weatherProfile:
      return "Wo dich auf der Route Regen oder Schnee trifft, und die Nullgradgrenze"
    case .windCompass:
      return "Oben ist deine Richtung, der Pfeil zeigt, wohin der Wind bläst"
    default: return nil
    }
  }

  /// The name in the picker, with the rolling NGP's window
  func title(ngpMinutes: Int) -> String {
    self == .normalizedGradedPaceRolling ? "NGP Ø letzte \(ngpMinutes) min" : title
  }

  /// The label on the watch face, with the rolling NGP's window
  func label(ngpMinutes: Int) -> String {
    self == .normalizedGradedPaceRolling ? "NGP Ø \(ngpMinutes) MIN" : label
  }

  /// Whose figure and name stand over a trend set to a lap's or the whole
  /// recording's average
  func valueField(_ style: FieldStyle?, showsPace: Bool) -> DataField {
    let isLap = style?.value == "lap"
    guard isLap || style?.value == "average" else { return self }
    switch self {
    case .heartRateTrend: return isLap ? .lapHeartRate : .averageHeartRate
    case .powerTrend: return isLap ? .lapPower : .averagePower
    case .gradedPaceTrend: return isLap ? .lapNormalizedGradedPace : .normalizedGradedPace
    case .paceTrend:
      if showsPace { return isLap ? .lapPace : .averagePace }
      return isLap ? .lapSpeed : .averageSpeed
    default: return self
    }
  }

  /// Whether the label already says the unit ("KM/H", "WATT Ø")
  var labelNamesUnit: Bool {
    switch self {
    case .speed, .averageSpeed, .maxSpeed, .lapSpeed, .lastLapSpeed,
      .power, .power3s, .averagePower, .maxPower, .lapPower,
      .heartRatePercentMax, .calories, .powerZoneArc, .powerTrend, .bestPower:
      return true
    default: return false
    }
  }

  /// Drawn as a figure with a picture
  var isGraphic: Bool { categories.first == .graphic }

  /// The fields of a category, in the picker's order
  static func fields(in category: Category) -> [DataField] {
    allCases.filter { $0.categories.contains(category) }
  }
}

/// What a field shows: the value and its unit
struct FieldValue {
  var text: String
  var unit: String = ""
  /// A colour hint: in, below or above the target of the current step
  var status: TargetStatus? = nil
  /// Instead of the field's own, where the figure depends on the step
  var label: String? = nil
}

enum TargetStatus { case below, inRange, above }

extension DataField {
  func value(_ m: MetricsSnapshot, interval: IntervalStatus?) -> FieldValue {
    let f = Format.self
    switch self {
    case .time: return FieldValue(text: f.duration(m.activeTime))
    case .elapsedTime: return FieldValue(text: f.duration(m.elapsedTime))
    case .clock: return FieldValue(text: f.clock(m.clock))
    case .distance: return f.distance(m.distance)
    case .pace: return FieldValue(text: f.pace(m.speed), unit: "/km")
    case .averagePace: return FieldValue(text: f.pace(m.averageSpeed), unit: "/km")
    case .speed: return FieldValue(text: f.speed(m.speed), unit: "km/h")
    case .averageSpeed: return FieldValue(text: f.speed(m.averageSpeed), unit: "km/h")
    case .maxSpeed: return FieldValue(text: f.speed(m.maxSpeed), unit: "km/h")
    case .gradeAdjustedPace: return FieldValue(text: f.pace(m.gradeAdjustedSpeed), unit: "/km")
    case .normalizedGradedPace:
      return FieldValue(text: f.pace(m.normalizedGradedSpeed), unit: "/km")
    case .normalizedGradedPaceRolling:
      return FieldValue(text: f.pace(m.rollingNormalizedGradedSpeed), unit: "/km")
    case .lastLapNormalizedGradedPace:
      return FieldValue(text: f.pace(m.lastLap?.normalizedGradedSpeed), unit: "/km")
    case .heartRate: return FieldValue(text: f.integer(m.heartRate), unit: "bpm")
    case .averageHeartRate: return FieldValue(text: f.integer(m.averageHeartRate), unit: "bpm")
    case .maxHeartRate: return FieldValue(text: f.integer(m.maxHeartRate), unit: "bpm")
    case .heartRateZone: return FieldValue(text: m.heartRateZone.map { "Z\($0)" } ?? "--")
    case .heartRatePercentMax: return FieldValue(text: f.integer(m.heartRatePercentMax), unit: "%")
    case .power: return FieldValue(text: f.integer(m.power), unit: "W")
    case .power3s: return FieldValue(text: f.integer(m.power3s), unit: "W")
    case .averagePower: return FieldValue(text: f.integer(m.averagePower), unit: "W")
    case .normalizedPower: return FieldValue(text: f.integer(m.normalizedPower), unit: "W")
    case .maxPower: return FieldValue(text: f.integer(m.maxPower), unit: "W")
    case .powerZone: return FieldValue(text: m.powerZone.map { "Z\($0)" } ?? "--")
    case .cadence: return FieldValue(text: f.integer(m.cadence), unit: "/min")
    case .averageCadence: return FieldValue(text: f.integer(m.averageCadence), unit: "/min")
    case .strideLength: return FieldValue(text: f.decimal(m.strideLength, digits: 2), unit: "m")
    case .groundContactTime: return FieldValue(text: f.integer(m.groundContactTime), unit: "ms")
    case .verticalOscillation:
      return FieldValue(text: f.decimal(m.verticalOscillation, digits: 1), unit: "cm")
    case .altitude: return FieldValue(text: f.integer(m.altitude), unit: "m")
    case .ascent: return FieldValue(text: f.integer(m.ascent), unit: "m")
    case .descent: return FieldValue(text: f.integer(m.descent), unit: "m")
    case .grade: return FieldValue(text: f.integer(m.grade.map { $0 * 100 }), unit: "%")
    case .verticalSpeed: return FieldValue(text: f.integer(m.verticalSpeed), unit: "m/h")
    case .averageAscentSpeed: return FieldValue(text: f.integer(m.averageAscentSpeed), unit: "m/h")
    case .calories: return FieldValue(text: f.integer(m.calories), unit: "kcal")
    case .lapNumber: return FieldValue(text: "\(m.lapNumber)")
    case .lapTime: return FieldValue(text: f.duration(m.lap.time))
    case .lapDistance: return f.distance(m.lap.distance)
    case .lapPace: return FieldValue(text: f.pace(m.lap.averageSpeed), unit: "/km")
    case .lapSpeed: return FieldValue(text: f.speed(m.lap.averageSpeed), unit: "km/h")
    case .lapHeartRate: return FieldValue(text: f.integer(m.lap.averageHeartRate), unit: "bpm")
    case .lapPower: return FieldValue(text: f.integer(m.lap.averagePower), unit: "W")
    case .lapNormalizedGradedPace:
      return FieldValue(text: f.pace(m.lap.normalizedGradedSpeed), unit: "/km")
    case .lapAscent: return FieldValue(text: f.integer(m.lap.ascent), unit: "m")
    case .lapAscentSpeed: return FieldValue(text: f.integer(m.lap.averageAscentSpeed), unit: "m/h")
    case .lastLapTime: return FieldValue(text: m.lastLap.map { f.duration($0.time) } ?? "--")
    case .lastLapPace: return FieldValue(text: f.pace(m.lastLap?.averageSpeed), unit: "/km")
    case .lastLapSpeed: return FieldValue(text: f.speed(m.lastLap?.averageSpeed), unit: "km/h")
    case .stepRemaining:
      guard let interval else { return FieldValue(text: "--") }
      return FieldValue(text: interval.remainingText, unit: interval.remainingUnit)
    case .stepTarget:
      guard let interval, let target = interval.target else { return FieldValue(text: "--") }
      return FieldValue(text: target.rangeText, unit: target.unit, status: interval.status)
    case .heartRateZoneArc, .heartRateTrend: return DataField.heartRate.value(m, interval: interval)
    case .powerZoneArc, .powerTrend: return DataField.power3s.value(m, interval: interval)
    case .paceTrend, .paceAgainstAverage:
      return (m.showsPace ? DataField.pace : .speed).value(m, interval: interval)
    case .gradedPaceTrend: return DataField.gradeAdjustedPace.value(m, interval: interval)
    case .timeInZones: return DataField.heartRateZone.value(m, interval: interval)
    case .altitudeProfile: return DataField.altitude.value(m, interval: interval)
    case .lapBars: return (m.showsPace ? DataField.lapPace : .lapSpeed).value(m, interval: interval)
    case .lapProgress:
      // A step of a planned session counts down, a lap counts up
      if let interval, !interval.finished {
        return FieldValue(text: interval.remainingText, unit: interval.remainingUnit)
      }
      return DataField.lapDistance.value(m, interval: interval)
    case .gradeSlope: return DataField.grade.value(m, interval: interval)
    case .cadenceBand: return DataField.cadence.value(m, interval: interval)
    case .stepValue:
      guard let interval, let target = interval.target else {
        return (m.showsPace ? DataField.pace : .speed).labelledValue(m, interval: interval)
      }
      return FieldValue(
        text: interval.currentText ?? "--", unit: target.kind == .pace ? "/km" : "",
        status: interval.status, label: target.label)
    case .stepAverage:
      let field = interval?.target?.averageField ?? (m.showsPace ? .lapPace : .lapSpeed)
      return field.labelledValue(m, interval: interval)
    case .stepNumber:
      guard let interval else { return FieldValue(text: "--") }
      return FieldValue(
        text: interval.step.repeatLabel ?? "\(min(interval.index, interval.count))/\(interval.count)")
    case .waypointDistance: return remaining(m.route?.waypoint) { f.distance($0.distance) }
    case .waypointAscent: return remaining(m.route?.waypoint) { f.meters($0.ascent) }
    case .waypointDescent: return remaining(m.route?.waypoint) { f.meters($0.descent) }
    case .waypointTime:
      return remaining(m.route?.waypoint) { FieldValue(text: f.duration($0.time)) }
    case .waypointArrival:
      return remaining(m.route?.waypoint) { FieldValue(text: f.clock(m.clock + $0.time)) }
    case .endDistance: return remaining(m.route?.end) { f.distance($0.distance) }
    case .endAscent: return remaining(m.route?.end) { f.meters($0.ascent) }
    case .endDescent: return remaining(m.route?.end) { f.meters($0.descent) }
    case .endTime: return remaining(m.route?.end) { FieldValue(text: f.duration($0.time)) }
    case .endArrival:
      return remaining(m.route?.end) { FieldValue(text: f.clock(m.clock + $0.time)) }
    case .climbDistance: return climb(m) { f.distance($0.distance) }
    case .climbAscent: return climb(m) { f.meters($0.ascent) }
    case .climbGrade: return climb(m) { FieldValue(text: f.integer($0.grade), unit: "%") }
    case .climbTime: return climb(m) { FieldValue(text: f.duration($0.time)) }
    case .slopeHere: return FieldValue(text: f.integer(m.slope?.here), unit: "°")
    case .slopeAround: return FieldValue(text: f.integer(m.slope?.steepest), unit: "°")
    case .lapHeartRateBars: return DataField.lapHeartRate.value(m, interval: interval)
    case .paceTarget:
      if let interval, !interval.finished, let target = interval.target,
        target.kind == .pace || target.kind == .speed
      {
        return DataField.stepValue.value(m, interval: interval)
      }
      return (m.showsPace ? DataField.pace : .speed).value(m, interval: interval)
    case .kilometerBars:
      let speed = m.history?.kilometers.last.map { 1000 / $0 }
      return m.showsPace
        ? FieldValue(text: f.pace(speed), unit: "/km") : FieldValue(text: f.speed(speed), unit: "km/h")
    case .climbRateBars: return DataField.verticalSpeed.value(m, interval: interval)
    case .routeProgress: return DataField.endAscent.value(m, interval: interval)
    case .routeWaypoints: return DataField.waypointDistance.value(m, interval: interval)
    case .bestPower:
      // The longest effort there is so far
      return FieldValue(text: f.integer(m.history?.bestPower.compactMap { $0 }.last), unit: "W")
    case .cadenceTarget: return DataField.cadence.value(m, interval: interval)
    case .lapRace:
      guard let gap = m.lapGap else { return FieldValue(text: "--") }
      return FieldValue(text: "\(gap < 0 ? "−" : "+")\(f.integer(abs(gap)))", unit: "m")
    case .goalRings:
      guard let part = m.goals?.parts(m).first else { return FieldValue(text: "--") }
      return FieldValue(text: f.integer(part.done / part.goal * 100), unit: "%")
    case .paceHeartRate:
      return FieldValue(text: f.decimal(m.history?.decoupling, digits: 1), unit: "%")
    case .temperature:
      return FieldValue(text: WeatherStatus.degrees(m.weather?.now?.temperature))
    case .feelsLike: return FieldValue(text: WeatherStatus.degrees(m.weather?.now?.feelsLike))
    case .gusts, .windCompass:
      return FieldValue(text: f.integer(m.weather?.now?.gusts), unit: "km/h")
    case .precipitationStart:
      guard let weather = m.weather, weather.now != nil else { return FieldValue(text: "--") }
      guard let falling = weather.falling else { return FieldValue(text: "keiner") }
      let name = falling.kind.title.uppercased()
      return falling.isNow
        ? FieldValue(text: falling.until.map(f.clock) ?? "jetzt", label: falling.until == nil ? name : "\(name) BIS")
        : FieldValue(text: f.clock(falling.from), label: "\(name) AB")
    case .precipitationBars:
      guard let weather = m.weather, weather.now != nil else { return FieldValue(text: "--") }
      guard let falling = weather.falling else { return FieldValue(text: "trocken") }
      return FieldValue(text: falling.isNow ? "jetzt" : f.clock(falling.from))
    case .weatherProfile:
      return FieldValue(text: f.integer(m.weather?.now?.freezingLevel), unit: "m")
    }
  }

  /// Nothing to show without a climb ahead
  private func climb(
    _ m: MetricsSnapshot, _ show: (RouteClimbStatus) -> FieldValue
  ) -> FieldValue {
    m.route?.climb.map(show) ?? FieldValue(text: "--")
  }

  /// Nothing to show without a route
  private func remaining(_ target: RouteTarget?, _ show: (RouteTarget) -> FieldValue) -> FieldValue {
    target.map(show) ?? FieldValue(text: "--")
  }
}

extension DataField {
  /// A figure shown in another field's place, under its own name
  fileprivate func labelledValue(_ m: MetricsSnapshot, interval: IntervalStatus?) -> FieldValue {
    var value = value(m, interval: interval)
    value.label = label
    if labelNamesUnit { value.unit = "" }
    return value
  }
}

/// Number formats of the watch face
enum Format {
  static func duration(_ seconds: TimeInterval) -> String {
    let total = max(0, Int(seconds.rounded(.down)))
    let h = total / 3600
    let m = (total % 3600) / 60
    let s = total % 60
    return h > 0
      ? String(format: "%d:%02d:%02d", h, m, s)
      : String(format: "%d:%02d", m, s)
  }

  static func clock(_ date: Date) -> String {
    let c = Calendar.current.dateComponents([.hour, .minute], from: date)
    return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
  }

  /// Meters below 1 km, kilometers with two decimals above
  static func distance(_ meters: Double) -> FieldValue {
    if meters < 1000 {
      return FieldValue(text: "\(Int(meters.rounded()))", unit: "m")
    }
    return FieldValue(text: String(format: "%.2f", meters / 1000), unit: "km")
  }

  static func meters(_ value: Double) -> FieldValue {
    FieldValue(text: integer(value), unit: "m")
  }

  /// Minutes per kilometer; nothing when standing or crawling
  static func pace(_ speed: Double?) -> String {
    guard let speed, speed > 0.3 else { return "--:--" }
    let secondsPerKm = 1000 / speed
    guard secondsPerKm < 60 * 60 else { return "--:--" }
    let total = Int(secondsPerKm.rounded())
    return String(format: "%d:%02d", total / 60, total % 60)
  }

  static func speed(_ speed: Double?) -> String {
    guard let speed, speed >= 0 else { return "--" }
    return String(format: "%.1f", speed * 3.6)
  }

  static func integer(_ value: Double?) -> String {
    guard let value, value.isFinite else { return "--" }
    return "\(Int(value.rounded()))"
  }

  static func decimal(_ value: Double?, digits: Int) -> String {
    guard let value, value.isFinite else { return "--" }
    return String(format: "%.\(digits)f", value)
  }
}
