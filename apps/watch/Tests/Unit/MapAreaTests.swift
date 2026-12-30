import XCTest

@testable import OpenAthleteWatch

/// The areas chosen in the app: loaded, replaced, renamed and removed
final class MapAreaTests: XCTestCase {
  /// Keeps what was asked for, and brings nothing by itself
  private final class Loader: MapLoader {
    var onEvent: ((MapFile, MapFileEvent) -> Void)?
    var started: [MapFile] = []
    var cancels: [(MapFile) -> Bool] = []

    func running() async -> Set<MapFile> { [] }
    func start(_ file: MapFile, _ request: URLRequest) { started.append(file) }
    func cancel(where isUnwanted: @escaping (MapFile) -> Bool) { cancels.append(isUnwanted) }
  }

  private let suiteName = "MapAreaTests"
  private var defaults: UserDefaults!
  private var directory: URL!
  private var loader: Loader!
  /// How often the map page got another map
  private var shown = 0

  override func setUpWithError() throws {
    defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
    defaults.removePersistentDomain(forName: suiteName)
    directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    loader = Loader()
    shown = 0
  }

  override func tearDown() {
    defaults.removePersistentDomain(forName: suiteName)
    try? FileManager.default.removeItem(at: directory)
  }

  private func store() -> VectorMapStore {
    VectorMapStore(
      directory: directory.appendingPathComponent("maps"), defaults: defaults,
      loader: { self.loader }, show: { _ in self.shown += 1 })
  }

  private func fixture(_ part: MapFile.Part) throws -> URL {
    try XCTUnwrap(
      Bundle(for: Self.self).url(
        forResource: "zugspitze-\(part.rawValue)", withExtension: "pmtiles"))
  }

  private func size(_ part: MapFile.Part) throws -> Int {
    try Data(contentsOf: fixture(part)).count
  }

  private func area(
    _ id: Int = 1, name: String = "Wetterstein", version: String = "a",
    pois: [String] = ["SUMMIT"], status: String = "READY"
  ) throws -> MapArea {
    MapArea(
      mapAreaId: id, name: name, pois: pois, status: status, failure: nil, progress: 100,
      version: version, mapBytes: try size(.map), heightBytes: try size(.heights), sources: [])
  }

  private func take(
    _ areas: [MapArea], by store: VectorMapStore, running: Set<MapFile> = []
  ) {
    store.take(areas, running: running) { _ in
      URLRequest(url: URL(string: "https://example.org")!)
    }
  }

  private func arrive(_ part: MapFile.Part, _ version: String = "a") throws {
    let place = directory.appendingPathComponent("download")
    try? FileManager.default.removeItem(at: place)
    try FileManager.default.copyItem(at: fixture(part), to: place)
    loader.onEvent?(MapFile(areaId: 1, version: version, part: part), .arrived(place))
  }

  private func files() -> [String] {
    let folder = directory.appendingPathComponent("maps/1").path
    return ((try? FileManager.default.contentsOfDirectory(atPath: folder)) ?? []).sorted()
  }

  func testReadsTheServersList() throws {
    let json = """
      {"areas":[{"mapAreaId":7,"name":"Karwendel","pois":["WATER","NEW"],
      "bbox":[11.2,47.3,11.5,47.5],"routeId":null,"width":null,"status":"READY","failure":null,
      "progress":100,"version":"m1x","mapBytes":5,"heightBytes":3,"dataFrom":"2026-12-29",
      "sources":[{"name":"OSM","producer":"OSMF","license":"ODbL","website":"https://osm.org"}],
      "watch":null}],"settings":{"kind":"VECTOR","changedAt":null}}
      """
    let list = try JSONDecoder().decode(MapAreaList.self, from: Data(json.utf8))
    let area = try XCTUnwrap(list.areas.first)
    XCTAssertEqual(area.places, [.water])
    XCTAssertEqual(area.files.map(\.file.path), [
      "map-area/7/file/map?version=m1x", "map-area/7/file/height?version=m1x",
    ])
    XCTAssertTrue(list.settings.isVector)
  }

  func testLoadsAnAreaAndKeepsIt() throws {
    let store = store()
    XCTAssertNil(store.active)
    take([try area()], by: store)
    XCTAssertEqual(Set(loader.started.map(\.part)), [.map, .heights])
    XCTAssertEqual(store.loading, [1: 0])

    loader.onEvent?(loader.started[0], .progress(Int64(try size(.map) / 2)))
    XCTAssertGreaterThan(try XCTUnwrap(store.loading[1]), 0)
    try arrive(.map)
    XCTAssertNil(store.active, "Half an area is no map yet")
    XCTAssertLessThan(try XCTUnwrap(store.currentReport.areas.first?.progress), 100)
    try arrive(.heights)
    XCTAssertNotNil(store.active)
    XCTAssertEqual(store.loading, [:])
    XCTAssertEqual(
      store.currentReport.areas, [.init(mapAreaId: 1, version: "a", progress: 100)])

    // After the next start of the app
    let next = self.store()
    XCTAssertNotNil(next.active)
    XCTAssertNotNil(next.middle(of: 1))
    loader.started = []
    take([try area()], by: next)
    XCTAssertEqual(loader.started, [])
  }

  func testDoesNotStartTwiceWhatIsOnItsWay() throws {
    let store = store()
    let map = MapFile(areaId: 1, version: "a", part: .map)
    take([try area()], by: store, running: [map])
    XCTAssertEqual(loader.started.map(\.part), [.heights])
    XCTAssertTrue(loader.cancels.isEmpty)
  }

  func testKeepsTheOldMapUntilTheNewOneIsHere() throws {
    let store = store()
    take([try area()], by: store)
    try arrive(.map)
    try arrive(.heights)

    take([try area(version: "b", status: "BUILDING")], by: store)
    XCTAssertEqual(store.held, [1: "a"])
    take([try area(version: "b")], by: store)
    try arrive(.map, "b")
    XCTAssertEqual(store.held, [1: "a"])
    XCTAssertNotNil(store.active)
    try arrive(.heights, "b")
    XCTAssertEqual(store.held, [1: "b"])
    XCTAssertEqual(files(), ["b-height.pmtiles", "b-map.pmtiles"])

    // What was asked for before the area was cut anew
    try arrive(.map, "a")
    XCTAssertEqual(files().count, 2)
  }

  func testANewNameAndOtherPlacesNeedNoDownload() throws {
    let store = store()
    take([try area()], by: store)
    try arrive(.map)
    try arrive(.heights)
    loader.started = []
    let before = shown
    take([try area(name: "Hausberge")], by: store)
    XCTAssertEqual(store.areas.first?.name, "Hausberge")
    XCTAssertEqual(shown, before)
    take([try area(name: "Hausberge", pois: ["SUMMIT", "WATER"])], by: store)
    XCTAssertEqual(shown, before + 1)
    XCTAssertEqual(loader.started, [])
  }

  func testRemovesWhatTheAppRemoved() throws {
    let store = store()
    take([try area()], by: store)
    try arrive(.map)
    try arrive(.heights)
    let other = MapFile(areaId: 1, version: "b", part: .map)
    take([], by: store, running: [other])
    XCTAssertNil(store.active)
    XCTAssertEqual(files(), [])
    XCTAssertEqual(loader.cancels.map { $0(other) }, [true])
    XCTAssertTrue(store.currentReport.areas.isEmpty)
    XCTAssertNil(self.store().active)
  }

  func testRefusesAFileCutShort() throws {
    let store = store()
    take([try area()], by: store)
    let place = directory.appendingPathComponent("download")
    try Data(contentsOf: fixture(.map)).prefix(20_000).write(to: place)
    loader.onEvent?(MapFile(areaId: 1, version: "a", part: .map), .arrived(place))
    XCTAssertEqual(files(), [])
  }

  func testTheLatestChoiceOfTheMapKindStands() throws {
    let store = store()
    let nobody = MapKindSetting(kind: "VECTOR", changedAt: nil)
    XCTAssertTrue(store.isChosen)
    XCTAssertNil(store.unsentKind(nobody))

    store.take(MapKindSetting(kind: "PICTURE", changedAt: "2026-12-30T10:00:00.000Z"), sent: nil)
    XCTAssertFalse(store.isChosen)

    let chosen = Date()
    store.choose(true, at: chosen)
    XCTAssertEqual(store.unsentKind(nobody)?.kind, "VECTOR")
    // Chosen once more while the first choice was on its way
    store.choose(false, at: chosen.addingTimeInterval(1))
    store.take(MapKindSetting(kind: "VECTOR", changedAt: "2026-12-30T11:00:00.000Z"), sent: chosen)
    XCTAssertFalse(store.isChosen)
    XCTAssertEqual(store.unsentKind(nobody)?.kind, "PICTURE")
  }

  func testNamesADownloadSoThatItIsKnownAgain() {
    let file = MapFile(areaId: 12, version: "m1x", part: .heights)
    XCTAssertEqual(MapFile(name: file.name), file)
    XCTAssertNil(MapFile(name: nil))
    XCTAssertNil(MapFile(name: "12/m1x"))
  }
}
