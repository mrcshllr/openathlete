import CoreBluetooth
import Foundation
import Observation
import WatchKit

enum SensorKind: String, Codable, CaseIterable, Identifiable {
  case footPod, heartRate, bike
  var id: String { rawValue }

  var title: String {
    switch self {
    case .footPod: return "Laufsensor"
    case .heartRate: return "HF-Gurt"
    case .bike: return "Radsensor"
    }
  }

  var examples: String {
    switch self {
    case .footPod: return "Stryd, Footpod"
    case .heartRate: return "Polar, Garmin …"
    case .bike: return "Leistung, Kadenz"
    }
  }

  var symbol: String {
    switch self {
    case .footPod: return "shoe.fill"
    case .heartRate: return "heart.fill"
    case .bike: return "bicycle"
    }
  }

  /// What the athlete can take from it or leave to the watch
  var values: [SensorValue] {
    switch self {
    case .footPod: return SensorValue.allCases
    case .heartRate: return []
    case .bike: return [.power, .cadence]
    }
  }

  /// Never more than two for one sport, see SensorManager.maxConnections
  func serves(_ sport: Sport) -> Bool {
    switch self {
    case .footPod: return sport.kind == .run || sport.kind == .walk
    case .heartRate: return true
    case .bike: return sport.kind == .bike
    }
  }
}

/// What a sensor can measure in place of the watch
enum SensorValue: String, Codable, CaseIterable, Identifiable {
  case power, pace, distance, cadence
  var id: String { rawValue }

  var title: String {
    switch self {
    case .power: return "Leistung"
    case .pace: return "Pace"
    case .distance: return "Distanz"
    case .cadence: return "Kadenz"
    }
  }
}

/// A sensor paired with the app. The identifier is this watch's own name for
/// it and means nothing on another device, so sensors are not synced.
struct Sensor: Codable, Identifiable, Equatable {
  let id: UUID
  var name: String
  var kind: SensorKind
  var uses: Set<SensorValue>
  /// See StepCadence; learned on the first run
  var countsOneFoot: Bool?

  init(id: UUID, name: String, kind: SensorKind) {
    self.id = id
    self.name = name
    self.kind = kind
    uses = Set(kind.values)
  }
}

struct FoundSensor: Identifiable, Equatable {
  let id: UUID
  var name: String
  var signal: Int
}

/// Connects the paired sensors over Bluetooth, one of each kind. Views and
/// the recording `hold` the sensors they need; one nobody holds is let go, so
/// that it can sleep.
///
/// The Info.plist deliberately has no `bluetooth-central`: a running workout
/// already is a background session, and that mode puts the connection under
/// watchOS's limit of background notifications, which a reading every second
/// uses up within minutes.
@Observable
final class SensorManager: NSObject {
  static let shared = SensorManager()
  /// watchOS gives an app no more at a time
  static let maxConnections = 2

  private(set) var sensors: [Sensor] = [] { didSet { save(sensors, Self.sensorsKey) } }
  private(set) var connected: Set<UUID> = []
  private(set) var found: [FoundSensor] = []
  private(set) var logs: [UUID: SensorLog] = [:] { didSet { save(logs, Self.logsKey) } }
  /// The strap's latest value, for the views before a start
  private(set) var heartRate: Double?
  private(set) var problem: String?

  @ObservationIgnored var onHeartRate: ((Double) -> Void)?
  @ObservationIgnored var onPower: ((Double) -> Void)?
  /// Speed in m/s and both feet's steps a minute, once these are known
  @ObservationIgnored var onFootPod: ((_ speed: Double, _ cadence: Double?) -> Void)?
  /// Turns of a bike's cranks a minute
  @ObservationIgnored var onCadence: ((Double) -> Void)?
  @ObservationIgnored var onConnection: ((Sensor, _ isConnected: Bool) -> Void)?

  @ObservationIgnored private var central: CBCentralManager?
  @ObservationIgnored private var peripherals: [UUID: CBPeripheral] = [:]
  @ObservationIgnored private var holders: [String: Set<UUID>] = [:]
  @ObservationIgnored private var searchedKind: SensorKind?
  /// By the measurement the turns came with: each has a count of its own
  @ObservationIgnored private var cranks: [CBUUID: CrankCadence] = [:]
  /// The logs of a running recording, written down only at its end
  @ObservationIgnored private var running: [UUID: SensorLog] = [:]

  private static let sensorsKey = "sensors"
  private static let logsKey = "sensorLogs"
  private static let heartRateService = CBUUID(string: "180D")
  private static let runningService = CBUUID(string: "1814")
  private static let powerService = CBUUID(string: "1818")
  private static let cadenceService = CBUUID(string: "1816")
  private static let heartRateValue = CBUUID(string: "2A37")
  private static let runningValue = CBUUID(string: "2A53")
  private static let powerValue = CBUUID(string: "2A63")
  private static let cadenceValue = CBUUID(string: "2A5B")

  private static func services(of kind: SensorKind) -> [CBUUID] {
    switch kind {
    case .footPod: return [runningService, powerService]
    case .heartRate: return [heartRateService]
    case .bike: return [powerService, cadenceService]
    }
  }

  override init() {
    super.init()
    sensors = load(Self.sensorsKey) ?? []
    logs = load(Self.logsKey) ?? [:]
  }

  // MARK: - Paired sensors

  func sensors(for sport: Sport) -> [Sensor] { sensors.filter { $0.kind.serves(sport) } }

  var missingKinds: [SensorKind] {
    SensorKind.allCases.filter { kind in !sensors.contains { $0.kind == kind } }
  }

  func add(_ found: FoundSensor, kind: SensorKind) {
    guard missingKinds.contains(kind) else { return }
    sensors.append(Sensor(id: found.id, name: found.name, kind: kind))
  }

  func remove(_ id: UUID) {
    sensors.removeAll { $0.id == id }
    logs[id] = nil
    for key in holders.keys { holders[key]?.remove(id) }
    letGo()
  }

  func use(_ value: SensorValue, _ isOn: Bool, of id: UUID) {
    guard let index = sensors.firstIndex(where: { $0.id == id }) else { return }
    if isOn { sensors[index].uses.insert(value) } else { sensors[index].uses.remove(value) }
  }

  // MARK: - Connections

  private var wanted: Set<UUID> { holders.values.reduce(into: []) { $0.formUnion($1) } }

  func hold(_ sensors: [Sensor], for holder: String) {
    holders[holder] = Set(sensors.map(\.id))
    guard !sensors.isEmpty, !Self.isDemo else { return }
    // One of these may need the place of a sensor just let go
    if connected.union(wanted).count > Self.maxConnections { letGo() }
    if start() { wanted.forEach(link) }
  }

  /// Not at once: from one view to the next, both let go and hold again
  func release(_ holder: String) {
    holders[holder] = nil
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.letGo() }
  }

  private func letGo() {
    let wanted = self.wanted
    for (id, peripheral) in peripherals where !wanted.contains(id) {
      central?.cancelPeripheralConnection(peripheral)
    }
  }

  /// The first call asks for the permission. True once Bluetooth is ready.
  private func start() -> Bool {
    if central == nil { central = CBCentralManager(delegate: self, queue: .main) }
    return central?.state == .poweredOn
  }

  private func link(_ id: UUID) {
    guard let central, central.state == .poweredOn, !connected.contains(id),
      let peripheral = peripherals[id]
        ?? central.retrievePeripherals(withIdentifiers: [id]).first
    else { return }
    peripherals[id] = peripheral
    peripheral.delegate = self
    // Waits without a time limit until the sensor is awake and near
    central.connect(peripheral)
  }

  // MARK: - Search

  func search(_ kind: SensorKind) {
    guard !Self.isDemo else { return }
    found = []
    searchedKind = kind
    if start() { scan() }
  }

  func stopSearch() {
    searchedKind = nil
    central?.stopScan()
  }

  private func scan() {
    guard let central, let kind = searchedKind else { return }
    let services = Self.services(of: kind)
    // Paired in the watch's settings, a strap is connected and silent
    for peripheral in central.retrieveConnectedPeripherals(withServices: services) {
      show(peripheral, name: peripheral.name, services: services, signal: 0)
    }
    // Without a filter: a pod need not announce the services it has
    central.scanForPeripherals(
      withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
  }

  private func show(_ peripheral: CBPeripheral, name: String?, services: [CBUUID], signal: Int) {
    guard let kind = searchedKind, !sensors.contains(where: { $0.id == peripheral.identifier })
    else { return }
    let isStryd = name?.lowercased().hasPrefix("stryd") == true
    switch kind {
    case .heartRate: guard services.contains(Self.heartRateService) else { return }
    // A power meter without running speed belongs to a bike, but for the Stryd
    case .footPod: guard isStryd || services.contains(Self.runningService) else { return }
    case .bike:
      guard !isStryd, !services.contains(Self.runningService),
        services.contains(Self.powerService) || services.contains(Self.cadenceService)
      else { return }
    }
    peripherals[peripheral.identifier] = peripheral
    let sensor = FoundSensor(
      id: peripheral.identifier, name: name ?? kind.title, signal: Self.bars(signal))
    if let index = found.firstIndex(where: { $0.id == sensor.id }) {
      if found[index] != sensor { found[index] = sensor }
    } else {
      found.append(sensor)
    }
  }

  /// 1 to 4. 127 stands for an unknown strength.
  private static func bars(_ rssi: Int) -> Int {
    switch rssi {
    case 0..<127, -55..<0: return 4
    case -68 ..< -55: return 3
    case -80 ..< -68: return 2
    default: return 1
    }
  }

  // MARK: - The recording's log

  func beginLog(_ sensors: [Sensor]) {
    let now = Date()
    running = [:]
    for sensor in sensors {
      running[sensor.id] = SensorLog(
        start: now, isConnected: connected.contains(sensor.id), isActive: Self.isActive)
    }
  }

  func endLog() {
    let now = Date()
    for (id, var log) in running {
      log.finish(at: now)
      logs[id] = log
    }
    running = [:]
  }

  private static var isActive: Bool { WKApplication.shared().applicationState == .active }

  // MARK: - Storage

  private func save<T: Encodable>(_ value: T, _ key: String) {
    guard !Self.isDemo, let data = try? JSONEncoder().encode(value) else { return }
    UserDefaults.standard.set(data, forKey: key)
  }

  private func load<T: Decodable>(_ key: String) -> T? {
    guard !Self.isDemo else { return nil }
    return UserDefaults.standard.data(forKey: key)
      .flatMap { try? JSONDecoder().decode(T.self, from: $0) }
  }
}

// MARK: - Bluetooth

extension SensorManager: CBCentralManagerDelegate {
  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    switch central.state {
    case .poweredOn: problem = nil
    case .poweredOff: problem = "Bluetooth ist ausgeschaltet."
    case .unauthorized:
      problem = "Erlaube OpenAthlete Bluetooth in den Einstellungen der Uhr unter Datenschutz."
    case .unsupported: problem = "Bluetooth ist hier nicht verfügbar."
    default: break
    }
    if central.state == .poweredOn {
      scan()
      wanted.forEach(link)
    } else {
      // No disconnection is reported for these, and their objects are void
      for id in connected { lost(id, reason: "Bluetooth aus") }
      peripherals = [:]
    }
  }

  func centralManager(
    _ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
    advertisementData: [String: Any], rssi: NSNumber
  ) {
    show(
      peripheral,
      name: advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name,
      services: advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? [],
      signal: rssi.intValue)
  }

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    let id = peripheral.identifier
    guard wanted.contains(id), let sensor = sensors.first(where: { $0.id == id }) else {
      central.cancelPeripheralConnection(peripheral)
      return
    }
    connected.insert(id)
    running[id]?.found(at: Date())
    if sensor.kind == .bike { cranks = [:] }
    peripheral.discoverServices(Self.services(of: sensor.kind))
    onConnection?(sensor, true)
  }

  func centralManager(
    _ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?
  ) {
    let id = peripheral.identifier
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
      guard let self, self.wanted.contains(id) else { return }
      self.link(id)
    }
  }

  func centralManager(
    _ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?
  ) {
    let id = peripheral.identifier
    // watchOS ends a connection of its own accord without an error
    lost(id, reason: error?.localizedDescription)
    if wanted.contains(id) { link(id) }
  }

  private func lost(_ id: UUID, reason: String?) {
    guard connected.remove(id) != nil else { return }
    running[id]?.lost(at: Date(), isActive: Self.isActive, reason: reason)
    guard let sensor = sensors.first(where: { $0.id == id }) else { return }
    if sensor.kind == .heartRate { heartRate = nil }
    onConnection?(sensor, false)
  }
}

extension SensorManager: CBPeripheralDelegate {
  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    for service in peripheral.services ?? [] {
      peripheral.discoverCharacteristics(
        [Self.heartRateValue, Self.runningValue, Self.powerValue, Self.cadenceValue],
        for: service)
    }
  }

  func peripheral(
    _ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?
  ) {
    for characteristic in service.characteristics ?? [] {
      peripheral.setNotifyValue(true, for: characteristic)
    }
  }

  func peripheral(
    _ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?
  ) {
    let id = peripheral.identifier
    guard let data = characteristic.value, error == nil,
      let index = sensors.firstIndex(where: { $0.id == id })
    else { return }
    let now = Date()
    switch characteristic.uuid {
    case Self.heartRateValue:
      guard let bpm = SensorData.heartRate(data) else { return }
      running[id]?.read("Puls", at: now)
      heartRate = bpm
      onHeartRate?(bpm)
    case Self.runningValue:
      guard let reading = SensorData.footPod(data) else { return }
      running[id]?.read("Pace", at: now)
      if sensors[index].countsOneFoot == nil,
        let oneFoot = StepCadence.countsOneFoot(reading)
      {
        sensors[index].countsOneFoot = oneFoot
      }
      onFootPod?(
        reading.speed,
        StepCadence.steps(reading.cadence, countsOneFoot: sensors[index].countsOneFoot))
    case Self.powerValue:
      guard let watts = SensorData.power(data) else { return }
      running[id]?.read("Leistung", at: now)
      onPower?(watts)
      if sensors[index].kind == .bike, let turns = SensorData.powerCranks(data) {
        read(turns, from: Self.powerValue, of: id, at: now)
      }
    case Self.cadenceValue:
      // A power meter may send its cranks twice
      guard cranks[Self.powerValue] == nil, let turns = SensorData.cadenceCranks(data)
      else { return }
      read(turns, from: Self.cadenceValue, of: id, at: now)
    default: break
    }
  }

  private func read(_ turns: CrankTurns, from value: CBUUID, of id: UUID, at now: Date) {
    running[id]?.read("Kadenz", at: now)
    if let rpm = cranks[value, default: CrankCadence()].read(turns, at: now) { onCadence?(rpm) }
  }
}

// MARK: - The UI tests' sensors

extension SensorManager {
  /// Sensors without Bluetooth, which the simulator does not have
  static let isDemo: Bool = {
    #if DEBUG
      return ProcessInfo.processInfo.arguments.contains { $0.hasPrefix("-demoSensors") }
    #else
      return false
    #endif
  }()

  #if DEBUG
    func startDemo() {
      let stryd = Sensor(id: UUID(), name: "Stryd", kind: .footPod)
      let arguments = ProcessInfo.processInfo.arguments
      found = [
        FoundSensor(id: UUID(), name: "Stryd", signal: 4),
        FoundSensor(id: UUID(), name: "Footpod", signal: 2),
      ]
      guard !arguments.contains("-demoSensorsNone") else { return }
      let strap = Sensor(id: UUID(), name: "Polar H10", kind: .heartRate)
      sensors = [stryd, strap]
      connected = arguments.contains("-demoSensorsLost") ? [strap.id] : [stryd.id, strap.id]
      if arguments.contains("-demoSensorsBike") {
        let bike = Sensor(id: UUID(), name: "Wattmesser", kind: .bike)
        sensors.append(bike)
        connected = [strap.id, bike.id]
      }
      heartRate = 62
      let start = Date().addingTimeInterval(-1860)
      var log = SensorLog(start: start, isConnected: true, isActive: true)
      log.read("Leistung", at: start.addingTimeInterval(1))
      log.read("Pace", at: start.addingTimeInterval(1))
      log.lost(at: start.addingTimeInterval(200), isActive: false, reason: nil)
      log.found(at: start.addingTimeInterval(214))
      log.finish(at: Date())
      logs = [stryd.id: log]
    }
  #endif
}
