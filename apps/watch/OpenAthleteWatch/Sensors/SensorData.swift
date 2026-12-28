import Foundation

/// What a foot pod says about the run, once or more a second
struct FootPodReading: Equatable {
  /// In m/s
  var speed: Double
  /// As sent: steps a minute, or those of one foot (see StepCadence)
  var cadence: Double
}

/// The turns of a bike's cranks as its sensor counts them: how many so far,
/// and when the last one ended, in 1/1024 s. Both start over at 65536.
struct CrankTurns: Equatable {
  var count: Int
  var time: Int
}

/// Reads the measurements of the Bluetooth standard's sensor services. The
/// bytes come from another device: anything too short is no measurement.
enum SensorData {
  /// Heart Rate Measurement (0x2A37). Nil while the strap says that it has
  /// no contact with the skin, or measures nothing.
  static func heartRate(_ data: Data) -> Double? {
    let bytes = [UInt8](data)
    guard bytes.count >= 2 else { return nil }
    let flags = bytes[0]
    // Bit 2: the strap knows about contact; bit 1: it has it
    if flags & 0b100 != 0, flags & 0b010 == 0 { return nil }
    let isWide = flags & 0b001 != 0
    guard !isWide || bytes.count >= 3 else { return nil }
    let bpm = isWide ? uint16(bytes, 1) : Int(bytes[1])
    return bpm > 0 ? Double(bpm) : nil
  }

  /// RSC Measurement (0x2A53)
  static func footPod(_ data: Data) -> FootPodReading? {
    let bytes = [UInt8](data)
    guard bytes.count >= 4 else { return nil }
    return FootPodReading(speed: Double(uint16(bytes, 1)) / 256, cadence: Double(bytes[3]))
  }

  /// Cycling Power Measurement (0x2A63), which running pods use as well
  static func power(_ data: Data) -> Double? {
    let bytes = [UInt8](data)
    guard bytes.count >= 4 else { return nil }
    return max(0, Double(Int16(truncatingIfNeeded: uint16(bytes, 2))))
  }

  /// The crank turns some power meters send behind the power. The fields
  /// before them are there or not, as the flags say.
  static func powerCranks(_ data: Data) -> CrankTurns? {
    let bytes = [UInt8](data)
    guard bytes.count >= 4 else { return nil }
    let flags = uint16(bytes, 0)
    guard flags & 1 << 5 != 0 else { return nil }
    var index = 4
    if flags & 1 << 0 != 0 { index += 1 }  // Balance of both pedals
    if flags & 1 << 2 != 0 { index += 2 }  // Torque
    if flags & 1 << 4 != 0 { index += 6 }  // Turns of the wheel
    return cranks(bytes, index)
  }

  /// CSC Measurement (0x2A5B) of a cadence sensor. Nil from one that only
  /// counts the wheel.
  static func cadenceCranks(_ data: Data) -> CrankTurns? {
    let bytes = [UInt8](data)
    guard let flags = bytes.first, flags & 0b10 != 0 else { return nil }
    return cranks(bytes, flags & 0b01 != 0 ? 7 : 1)
  }

  private static func cranks(_ bytes: [UInt8], _ index: Int) -> CrankTurns? {
    guard bytes.count >= index + 4 else { return nil }
    return CrankTurns(count: uint16(bytes, index), time: uint16(bytes, index + 2))
  }

  private static func uint16(_ bytes: [UInt8], _ index: Int) -> Int {
    Int(bytes[index]) | Int(bytes[index + 1]) << 8
  }
}

/// Some pods count both feet, others the one they are worn on, and none says
/// which. At a running speed the two cannot be confused; slower, a figure
/// can be either, so it is not used until the pod has been seen running.
enum StepCadence {
  private static let running = 2.2

  static func countsOneFoot(_ reading: FootPodReading) -> Bool? {
    guard reading.speed >= running else { return nil }
    if (60..<115).contains(reading.cadence) { return true }
    return reading.cadence >= 130 ? false : nil
  }

  /// Steps of both feet a minute
  static func steps(_ cadence: Double, countsOneFoot: Bool?) -> Double? {
    countsOneFoot.map { $0 ? cadence * 2 : cadence }
  }
}

/// Turns a minute from the counted turns of the cranks
struct CrankCadence {
  private var last: CrankTurns?
  private var turnedAt = Date.distantPast
  private var isStill = false
  /// Slower than 20 turns a minute is no pedalling
  private static let still: TimeInterval = 3

  /// Nil while there is nothing new to say
  mutating func read(_ turns: CrankTurns, at date: Date) -> Double? {
    let waited = date.timeIntervalSince(turnedAt)
    guard let last else {
      self.last = turns
      turnedAt = date
      return nil
    }
    guard turns.count != last.count else {
      if waited > Self.still { isStill = true }
      return isStill ? 0 : nil
    }
    self.last = turns
    turnedAt = date
    // The first turn after a rest spans the rest. And the sensor's clock
    // starts over every 64 s: after longer, the time between two is unknown.
    let isFirst = isStill || waited > 30
    isStill = false
    let time = (turns.time - last.time) & 0xFFFF
    guard !isFirst, time > 0 else { return nil }
    let rpm = Double((turns.count - last.count) & 0xFFFF) * 60 * 1024 / Double(time)
    return rpm <= 250 ? rpm : nil
  }
}

/// How well a sensor stayed connected during a recording. Kept for the last
/// one: whether watchOS holds the connection with the wrist down only shows
/// on a real run.
struct SensorLog: Codable, Equatable {
  struct Drop: Codable, Equatable {
    /// Seconds since the start, and until the sensor was back
    var at: TimeInterval
    var duration: TimeInterval?
    /// Whether the app was on the display at that moment
    var wasActive: Bool
    var reason: String?
  }

  let start: Date
  private(set) var end: Date?
  private(set) var drops: [Drop] = []
  /// The longest silence while connected
  private(set) var longestSilence: TimeInterval = 0
  private(set) var received: Set<String> = []
  private var lastReading: Date?

  init(start: Date, isConnected: Bool, isActive: Bool) {
    self.start = start
    if !isConnected { drops = [Drop(at: 0, wasActive: isActive)] }
  }

  var isLost: Bool { drops.last.map { $0.duration == nil } ?? false }

  mutating func lost(at date: Date, isActive: Bool, reason: String?) {
    guard !isLost, end == nil else { return }
    drops.append(Drop(at: date.timeIntervalSince(start), wasActive: isActive, reason: reason))
    lastReading = nil
  }

  mutating func found(at date: Date) {
    guard isLost, end == nil else { return }
    close(at: date)
  }

  mutating func read(_ value: String, at date: Date) {
    guard end == nil else { return }
    received.insert(value)
    if let lastReading {
      longestSilence = max(longestSilence, date.timeIntervalSince(lastReading))
    }
    lastReading = date
  }

  mutating func finish(at date: Date) {
    guard end == nil else { return }
    if isLost { close(at: date) }
    if let lastReading {
      longestSilence = max(longestSilence, date.timeIntervalSince(lastReading))
    }
    end = date
  }

  private mutating func close(at date: Date) {
    let last = drops.count - 1
    drops[last].duration = max(0, date.timeIntervalSince(start) - drops[last].at)
  }

  /// The share of the recording it was connected for, 0 to 1
  var connectedShare: Double {
    guard let end, end > start else { return 0 }
    let away = drops.reduce(0) { $0 + ($1.duration ?? 0) }
    return max(0, 1 - away / end.timeIntervalSince(start))
  }
}
