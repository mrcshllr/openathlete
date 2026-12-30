import Foundation

/// An area of the vector map as the server lists it (MapAreaDto)
struct MapArea: Codable, Equatable, Identifiable {
  struct Source: Codable, Hashable {
    var name: String
    var producer: String
    var license: String
  }

  var mapAreaId: Int
  var name: String
  /// Kept as sent: a category this version does not know is left out below
  var pois: [String]
  /// BUILDING, READY or FAILED
  var status: String
  var failure: String?
  var progress: Int
  /// Another one with each cut
  var version: String
  var mapBytes: Int
  var heightBytes: Int
  var sources: [Source]

  var id: Int { mapAreaId }
  var isReady: Bool { status == "READY" }
  var bytes: Int { mapBytes + heightBytes }
  var places: Set<MapPlace> { Set(pois.compactMap(MapPlace.init)) }

  /// The files it consists of, and their sizes
  var files: [(file: MapFile, bytes: Int)] {
    let parts: [(MapFile.Part, Int)] = [(.map, mapBytes), (.heights, heightBytes)]
    return parts.filter { $0.1 > 0 }
      .map { (file: MapFile(areaId: mapAreaId, version: version, part: $0.0), bytes: $0.1) }
  }
}

/// The areas and the map kind (MapAreaListDto)
struct MapAreaList: Decodable {
  var areas: [MapArea]
  var settings: MapKindSetting
}

struct MapKindSetting: Codable, Equatable {
  /// VECTOR or PICTURE
  var kind: String
  /// nil while nobody has chosen
  var changedAt: String?

  var isVector: Bool { kind != "PICTURE" }
}

/// What the watch holds, for the app to show (ReportMapAreasDto)
struct MapAreaReport: Encodable, Equatable {
  struct Entry: Encodable, Equatable {
    var mapAreaId: Int
    var version: String
    /// Percent
    var progress: Int
  }

  var areas: [Entry]

  /// Every tenth percent will do for the app
  func isNews(after last: MapAreaReport?) -> Bool {
    func coarse(_ report: MapAreaReport?) -> [Entry]? {
      report?.areas.map { entry in
        var entry = entry
        entry.progress /= 10
        return entry
      }
    }
    return coarse(self) != coarse(last)
  }
}
